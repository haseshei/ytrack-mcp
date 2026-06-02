/**
 * Metadata Cache Implementation (Cache-Aside Pattern)
 * 
 * Provides TTL-based caching for frequently accessed metadata to reduce
 * redundant API calls and improve performance.
 */

import { BULK_UPDATE_CONFIG } from '../config/bulk-update-constants.js';
import { createLogger, LogLevel } from '../logging/logger.js';

const logger = createLogger('MetadataCache', LogLevel.DEBUG);

/**
 * Cache entry with TTL-based expiration
 */
interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
}

/**
 * Cache statistics for monitoring
 */
export interface CacheStats {
  hits: number;
  misses: number;
  hitRate: number;
  size: number;
}

/**
 * Cache configuration
 */
export interface CacheConfig {
  ttlMs: number;
  maxSize: number;
  cleanupIntervalMs: number;
}

/**
 * Metadata cache interface
 */
export interface IMetadataCache {
  /**
   * Get cached metadata or fetch if not available
   * @param key Cache key
   * @param fetchFn Function to fetch data if not cached
   * @returns Cached or freshly fetched data
   */
  get<T>(key: string, fetchFn: () => Promise<T>): Promise<T>;

  /**
   * Invalidate cache entry
   * @param key Cache key to invalidate
   */
  invalidate(key: string): void;

  /**
   * Clear entire cache
   */
  clear(): void;

  /**
   * Get cache statistics
   */
  getStats(): CacheStats;

  /**
   * Destroy cache and cleanup resources
   */
  destroy(): void;
}

/**
 * Metadata cache implementation with TTL-based expiration
 */
export class MetadataCache implements IMetadataCache {
  private cache: Map<string, CacheEntry<any>>;
  private pending: Map<string, Promise<any>>;
  private hits: number;
  private misses: number;
  private config: CacheConfig;
  private cleanupTimer: NodeJS.Timeout | null;

  constructor(config?: Partial<CacheConfig>) {
    this.cache = new Map();
    this.pending = new Map();
    this.hits = 0;
    this.misses = 0;
    this.config = {
      ttlMs: config?.ttlMs ?? BULK_UPDATE_CONFIG.CACHING.TTL_MS,
      maxSize: config?.maxSize ?? BULK_UPDATE_CONFIG.CACHING.MAX_SIZE,
      cleanupIntervalMs: config?.cleanupIntervalMs ?? BULK_UPDATE_CONFIG.CACHING.CLEANUP_INTERVAL_MS,
    };
    this.cleanupTimer = null;

    logger.debug('MetadataCache initialized', {
      ttlMs: this.config.ttlMs,
      maxSize: this.config.maxSize,
      cleanupIntervalMs: this.config.cleanupIntervalMs,
    });

    // Start automatic cleanup
    this.startCleanup();
  }

  /**
   * Get cached data or fetch if not available
   * Includes fallback to direct API calls on cache errors
   */
  async get<T>(key: string, fetchFn: () => Promise<T>): Promise<T> {
    try {
      const entry = this.cache.get(key);
      const now = Date.now();

      // Check if entry exists and is not expired
      if (entry && (now - entry.timestamp) < entry.ttl) {
        this.hits++;
        const stats = this.getStats();
        logger.debug('Cache hit', {
          key,
          hitRate: stats.hitRate,
          cacheSize: stats.size,
        });
        return entry.data as T;
      }

      // In-flight deduplication: if a fetch for this key is already in progress,
      // await the same promise instead of issuing a redundant concurrent request.
      // Check BEFORE incrementing misses so coalesced callers don't inflate the counter.
      if (this.pending.has(key)) {
        logger.debug('Awaiting in-flight fetch', { key });
        return (await this.pending.get(key)!) as T;
      }

      // Cache miss - fetch data
      this.misses++;
      logger.debug('Cache miss', {
        key,
        reason: entry ? 'expired' : 'not_found',
      });

      const fetchPromise = fetchFn();
      this.pending.set(key, fetchPromise);
      let data: T;
      try {
        data = await fetchPromise;
      } finally {
        this.pending.delete(key);
      }

      // Store in cache (with error handling)
      try {
        this.set(key, data, this.config.ttlMs);
        
        const stats = this.getStats();
        logger.debug('Cache updated', {
          key,
          hitRate: stats.hitRate,
          cacheSize: stats.size,
        });
      } catch (cacheError) {
        // Cache write failed, but we have the data - log and continue
        logger.warn('Failed to update cache, continuing with fetched data', {
          key,
          error: cacheError instanceof Error ? cacheError.message : String(cacheError),
        });
      }

      return data;
    } catch (error) {
      // Cache operation failed - fall back to direct API call
      logger.error('Cache operation failed, falling back to direct fetch', {
        key,
        error: error instanceof Error ? error.message : String(error),
      });
      
      // Attempt direct fetch without caching
      try {
        const data = await fetchFn();
        logger.info('Direct fetch succeeded after cache failure', { key });
        return data;
      } catch (fetchError) {
        // Both cache and direct fetch failed
        logger.error('Direct fetch also failed after cache failure', {
          key,
          error: fetchError instanceof Error ? fetchError.message : String(fetchError),
        });
        throw fetchError;
      }
    }
  }

  /**
   * Set cache entry with TTL.
   * Eviction guard: only evict when the key is genuinely new.
   * Updating an existing key must never evict a third entry.
   */
  private set<T>(key: string, data: T, ttl: number): void {
    if (this.cache.size >= this.config.maxSize && !this.cache.has(key)) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) {
        this.cache.delete(firstKey);
      }
    }

    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      ttl,
    });
  }

  /**
   * Invalidate specific cache entry
   */
  invalidate(key: string): void {
    this.cache.delete(key);
  }

  /**
   * Clear entire cache
   */
  clear(): void {
    const previousSize = this.cache.size;
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
    
    logger.info('Cache cleared', {
      previousSize,
    });
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? this.hits / total : 0,
      size: this.cache.size,
    };
  }

  /**
   * Start automatic cleanup of expired entries
   */
  private startCleanup(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanupExpired();
    }, this.config.cleanupIntervalMs);

    // Prevent timer from keeping process alive
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  /**
   * Remove expired entries from cache
   */
  private cleanupExpired(): void {
    const now = Date.now();
    const keysToDelete: string[] = [];

    for (const [key, entry] of this.cache.entries()) {
      if ((now - entry.timestamp) >= entry.ttl) {
        keysToDelete.push(key);
      }
    }

    if (keysToDelete.length > 0) {
      logger.debug('Cleaning up expired cache entries', {
        expiredCount: keysToDelete.length,
        cacheSize: this.cache.size,
      });

      for (const key of keysToDelete) {
        this.cache.delete(key);
      }
      
      const stats = this.getStats();
      logger.info('Cache cleanup completed', {
        removedEntries: keysToDelete.length,
        remainingSize: stats.size,
        hitRate: stats.hitRate,
      });
    }
  }

  /**
   * Destroy cache and cleanup resources
   */
  destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.clear();
  }
}
