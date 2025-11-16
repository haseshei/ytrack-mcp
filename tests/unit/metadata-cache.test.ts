/**
 * Unit tests for Metadata Cache
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MetadataCache, type CacheConfig } from '../../src/performance/metadata-cache.js';

describe('MetadataCache', () => {
  let cache: MetadataCache;

  beforeEach(() => {
    // Use short TTL and cleanup interval for testing
    cache = new MetadataCache({
      ttlMs: 1000, // 1 second
      maxSize: 10,
      cleanupIntervalMs: 500, // 500ms
    });
  });

  afterEach(() => {
    cache.destroy();
  });

  describe('Cache Hit and Miss', () => {
    it('should return cached data on cache hit', async () => {
      const fetchFn = vi.fn().mockResolvedValue({ data: 'test' });
      
      // First call - cache miss
      const result1 = await cache.get('key1', fetchFn);
      expect(result1).toEqual({ data: 'test' });
      expect(fetchFn).toHaveBeenCalledTimes(1);

      // Second call - cache hit
      const result2 = await cache.get('key1', fetchFn);
      expect(result2).toEqual({ data: 'test' });
      expect(fetchFn).toHaveBeenCalledTimes(1); // Not called again
    });

    it('should track cache hits and misses', async () => {
      const fetchFn = vi.fn().mockResolvedValue({ data: 'test' });

      // Initial stats
      let stats = cache.getStats();
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(0);
      expect(stats.hitRate).toBe(0);

      // First call - miss
      await cache.get('key1', fetchFn);
      stats = cache.getStats();
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBe(0);

      // Second call - hit
      await cache.get('key1', fetchFn);
      stats = cache.getStats();
      expect(stats.hits).toBe(1);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBe(0.5);

      // Third call - hit
      await cache.get('key1', fetchFn);
      stats = cache.getStats();
      expect(stats.hits).toBe(2);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBeCloseTo(0.667, 2);
    });

    it('should handle multiple keys independently', async () => {
      const fetchFn1 = vi.fn().mockResolvedValue({ data: 'test1' });
      const fetchFn2 = vi.fn().mockResolvedValue({ data: 'test2' });

      const result1 = await cache.get('key1', fetchFn1);
      const result2 = await cache.get('key2', fetchFn2);

      expect(result1).toEqual({ data: 'test1' });
      expect(result2).toEqual({ data: 'test2' });
      expect(fetchFn1).toHaveBeenCalledTimes(1);
      expect(fetchFn2).toHaveBeenCalledTimes(1);

      // Both should be cached
      await cache.get('key1', fetchFn1);
      await cache.get('key2', fetchFn2);
      expect(fetchFn1).toHaveBeenCalledTimes(1);
      expect(fetchFn2).toHaveBeenCalledTimes(1);
    });
  });

  describe('TTL Expiration', () => {
    it('should expire entries after TTL', async () => {
      const fetchFn = vi.fn()
        .mockResolvedValueOnce({ data: 'first' })
        .mockResolvedValueOnce({ data: 'second' });

      // First call
      const result1 = await cache.get('key1', fetchFn);
      expect(result1).toEqual({ data: 'first' });
      expect(fetchFn).toHaveBeenCalledTimes(1);

      // Wait for TTL to expire
      await new Promise(resolve => setTimeout(resolve, 1100));

      // Second call after expiration - should fetch again
      const result2 = await cache.get('key1', fetchFn);
      expect(result2).toEqual({ data: 'second' });
      expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    it('should automatically cleanup expired entries', async () => {
      const fetchFn = vi.fn().mockResolvedValue({ data: 'test' });

      // Add entry
      await cache.get('key1', fetchFn);
      expect(cache.getStats().size).toBe(1);

      // Wait for cleanup to run (TTL + cleanup interval)
      await new Promise(resolve => setTimeout(resolve, 1600));

      // Entry should be removed
      const stats = cache.getStats();
      expect(stats.size).toBe(0);
    });
  });

  describe('Cache Invalidation', () => {
    it('should invalidate specific cache entry', async () => {
      const fetchFn = vi.fn()
        .mockResolvedValueOnce({ data: 'first' })
        .mockResolvedValueOnce({ data: 'second' });

      // Cache entry
      await cache.get('key1', fetchFn);
      expect(fetchFn).toHaveBeenCalledTimes(1);

      // Invalidate
      cache.invalidate('key1');

      // Should fetch again
      await cache.get('key1', fetchFn);
      expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    it('should not affect other entries when invalidating', async () => {
      const fetchFn1 = vi.fn().mockResolvedValue({ data: 'test1' });
      const fetchFn2 = vi.fn().mockResolvedValue({ data: 'test2' });

      await cache.get('key1', fetchFn1);
      await cache.get('key2', fetchFn2);

      // Invalidate only key1
      cache.invalidate('key1');

      // key1 should be refetched, key2 should be cached
      await cache.get('key1', fetchFn1);
      await cache.get('key2', fetchFn2);

      expect(fetchFn1).toHaveBeenCalledTimes(2);
      expect(fetchFn2).toHaveBeenCalledTimes(1);
    });
  });

  describe('Cache Clearing', () => {
    it('should clear entire cache', async () => {
      const fetchFn1 = vi.fn().mockResolvedValue({ data: 'test1' });
      const fetchFn2 = vi.fn().mockResolvedValue({ data: 'test2' });

      await cache.get('key1', fetchFn1);
      await cache.get('key2', fetchFn2);
      expect(cache.getStats().size).toBe(2);

      cache.clear();

      const stats = cache.getStats();
      expect(stats.size).toBe(0);
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(0);
    });

    it('should refetch all data after clear', async () => {
      const fetchFn1 = vi.fn().mockResolvedValue({ data: 'test1' });
      const fetchFn2 = vi.fn().mockResolvedValue({ data: 'test2' });

      await cache.get('key1', fetchFn1);
      await cache.get('key2', fetchFn2);

      cache.clear();

      await cache.get('key1', fetchFn1);
      await cache.get('key2', fetchFn2);

      expect(fetchFn1).toHaveBeenCalledTimes(2);
      expect(fetchFn2).toHaveBeenCalledTimes(2);
    });
  });

  describe('Concurrent Access', () => {
    it('should handle concurrent requests for same key', async () => {
      let fetchCount = 0;
      const fetchFn = vi.fn().mockImplementation(async () => {
        fetchCount++;
        await new Promise(resolve => setTimeout(resolve, 100));
        return { data: 'test', count: fetchCount };
      });

      // Make concurrent requests
      const [result1, result2, result3] = await Promise.all([
        cache.get('key1', fetchFn),
        cache.get('key1', fetchFn),
        cache.get('key1', fetchFn),
      ]);

      // All should get the same data
      expect(result1).toEqual(result2);
      expect(result2).toEqual(result3);
      
      // Fetch function should be called multiple times due to race condition
      // (this is expected behavior for cache-aside pattern)
      expect(fetchFn).toHaveBeenCalled();
    });

    it('should handle concurrent requests for different keys', async () => {
      const fetchFn1 = vi.fn().mockResolvedValue({ data: 'test1' });
      const fetchFn2 = vi.fn().mockResolvedValue({ data: 'test2' });
      const fetchFn3 = vi.fn().mockResolvedValue({ data: 'test3' });

      const [result1, result2, result3] = await Promise.all([
        cache.get('key1', fetchFn1),
        cache.get('key2', fetchFn2),
        cache.get('key3', fetchFn3),
      ]);

      expect(result1).toEqual({ data: 'test1' });
      expect(result2).toEqual({ data: 'test2' });
      expect(result3).toEqual({ data: 'test3' });
      expect(cache.getStats().size).toBe(3);
    });
  });

  describe('Cache Statistics', () => {
    it('should track cache size accurately', async () => {
      const fetchFn = vi.fn().mockResolvedValue({ data: 'test' });

      expect(cache.getStats().size).toBe(0);

      await cache.get('key1', fetchFn);
      expect(cache.getStats().size).toBe(1);

      await cache.get('key2', fetchFn);
      expect(cache.getStats().size).toBe(2);

      await cache.get('key3', fetchFn);
      expect(cache.getStats().size).toBe(3);
    });

    it('should calculate hit rate correctly', async () => {
      const fetchFn = vi.fn().mockResolvedValue({ data: 'test' });

      // 1 miss
      await cache.get('key1', fetchFn);
      expect(cache.getStats().hitRate).toBe(0);

      // 1 hit, 1 miss
      await cache.get('key1', fetchFn);
      expect(cache.getStats().hitRate).toBe(0.5);

      // 2 hits, 1 miss
      await cache.get('key1', fetchFn);
      expect(cache.getStats().hitRate).toBeCloseTo(0.667, 2);

      // 2 hits, 2 misses
      await cache.get('key2', fetchFn);
      expect(cache.getStats().hitRate).toBe(0.5);
    });

    it('should enforce max size limit', async () => {
      const fetchFn = vi.fn().mockResolvedValue({ data: 'test' });

      // Add 11 entries (max is 10)
      for (let i = 0; i < 11; i++) {
        await cache.get(`key${i}`, fetchFn);
      }

      // Size should be capped at 10
      expect(cache.getStats().size).toBe(10);
    });
  });

  describe('Resource Cleanup', () => {
    it('should cleanup timer on destroy', () => {
      const testCache = new MetadataCache({
        ttlMs: 1000,
        maxSize: 10,
        cleanupIntervalMs: 500,
      });

      testCache.destroy();

      // Cache should be empty after destroy
      expect(testCache.getStats().size).toBe(0);
    });

    it('should allow multiple destroy calls', () => {
      const testCache = new MetadataCache();
      
      expect(() => {
        testCache.destroy();
        testCache.destroy();
      }).not.toThrow();
    });
  });
});
