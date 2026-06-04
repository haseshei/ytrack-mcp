/**
 * Connection Pool Implementation (Object Pool Pattern)
 * 
 * This module implements HTTP connection pooling using the Object Pool pattern
 * to reuse connections across requests and minimize connection overhead.
 * 
 * Key features:
 * - Connection reuse with keep-alive
 * - Automatic stale connection detection and removal
 * - Pool size management
 * - Connection lifecycle tracking
 * - Performance metrics
 */

import { Agent } from 'undici';
import { BULK_UPDATE_CONNECTION_POOL } from '../config/bulk-update-constants.js';

/**
 * Represents a pooled HTTP connection with metadata
 */
export interface PooledConnection {
  /** Unique identifier for the connection */
  id: string;
  
  /** Undici Agent instance with keep-alive enabled */
  agent: Agent;
  
  /** Timestamp of last usage (milliseconds since epoch) */
  lastUsed: number;
  
  /** Number of requests made using this connection */
  requestCount: number;
  
  /** Whether the connection is currently in use */
  inUse: boolean;
}

/**
 * Statistics about the connection pool
 */
export interface PoolStats {
  /** Total number of connections in the pool */
  total: number;
  
  /** Number of connections currently in use */
  active: number;
  
  /** Number of idle connections available for use */
  idle: number;
  
  /** Total number of connections created since pool initialization */
  totalCreated: number;
  
  /** Total number of connections destroyed */
  totalDestroyed: number;
  
  /** Total number of times connections were acquired */
  totalAcquired: number;
  
  /** Total number of times connections were released */
  totalReleased: number;
}

/**
 * Configuration for the connection pool
 */
export interface ConnectionPoolConfig {
  /** Maximum number of connections in the pool */
  poolSize: number;
  
  /** Keep-alive timeout for idle connections (ms) */
  keepAliveTimeout: number;
  
  /** Maximum keep-alive timeout (ms) */
  keepAliveMaxTimeout: number;
  
  /** Maximum number of sockets per host */
  maxSockets: number;
}

/**
 * Interface for connection pool operations
 */
export interface IConnectionPool {
  /**
   * Acquire a connection from the pool or create a new one
   * @returns Promise resolving to a pooled connection
   */
  acquire(): Promise<PooledConnection>;
  
  /**
   * Return a connection to the pool
   * @param connection The connection to release
   */
  release(connection: PooledConnection): void;
  
  /**
   * Remove a failed connection from the pool
   * @param connection The connection to destroy
   */
  destroy(connection: PooledConnection): void;
  
  /**
   * Get pool statistics
   * @returns Current pool statistics
   */
  getStats(): PoolStats;
  
  /**
   * Clean up stale connections
   * Removes connections that have been idle for too long
   */
  cleanupStaleConnections(): void;
  
  /**
   * Shutdown the pool and close all connections
   */
  shutdown(): Promise<void>;
}

/**
 * Connection Pool implementation using the Object Pool pattern
 */
export class ConnectionPool implements IConnectionPool {
  private connections: Map<string, PooledConnection> = new Map();
  private config: ConnectionPoolConfig;
  private nextConnectionId = 1;
  private cleanupIntervalId?: NodeJS.Timeout | undefined;
  
  // Metrics
  private totalCreated = 0;
  private totalDestroyed = 0;
  private totalAcquired = 0;
  private totalReleased = 0;
  
  constructor(config?: Partial<ConnectionPoolConfig>) {
    this.config = {
      poolSize: config?.poolSize ?? BULK_UPDATE_CONNECTION_POOL.POOL_SIZE,
      keepAliveTimeout: config?.keepAliveTimeout ?? BULK_UPDATE_CONNECTION_POOL.KEEP_ALIVE_TIMEOUT_MS,
      keepAliveMaxTimeout: config?.keepAliveMaxTimeout ?? BULK_UPDATE_CONNECTION_POOL.KEEP_ALIVE_MAX_TIMEOUT_MS,
      maxSockets: config?.maxSockets ?? BULK_UPDATE_CONNECTION_POOL.MAX_SOCKETS,
    };
    
    // Start periodic cleanup of stale connections
    this.startCleanupInterval();
  }
  
  /**
   * Acquire a connection from the pool or create a new one
   * Includes connection health checking and automatic recovery
   */
  async acquire(): Promise<PooledConnection> {
    this.totalAcquired++;
    
    // Try to find an idle connection
    let idleConnection = this.findIdleConnection();
    
    // Validate the connection is still healthy
    if (idleConnection && this.isConnectionStale(idleConnection)) {
      // Connection is stale, destroy it and find another
      this.destroy(idleConnection);
      idleConnection = this.findIdleConnection();
    }
    
    if (idleConnection) {
      idleConnection.inUse = true;
      idleConnection.lastUsed = Date.now();
      return idleConnection;
    }
    
    // If pool is not full, create a new connection
    if (this.connections.size < this.config.poolSize) {
      return this.createConnection();
    }
    
    // Pool is full and no idle connections available
    // Wait for a connection to become available or create a temporary one
    // For now, create a temporary connection that won't be pooled
    return this.createConnection(true);
  }

  /**
   * Check if a connection is stale and should be replaced
   */
  private isConnectionStale(connection: PooledConnection): boolean {
    const now = Date.now();
    const idleTime = now - connection.lastUsed;
    
    // Connection is stale if it's been idle for too long
    return idleTime > this.config.keepAliveTimeout;
  }
  
  /**
   * Return a connection to the pool
   */
  release(connection: PooledConnection): void {
    this.totalReleased++;

    const pooledConnection = this.connections.get(connection.id);
    if (pooledConnection) {
      pooledConnection.inUse = false;
      pooledConnection.lastUsed = Date.now();
      pooledConnection.requestCount++;
    } else {
      // temporary overflow connection — close immediately
      connection.agent.close();
    }
  }
  
  /**
   * Remove a failed connection from the pool
   */
  destroy(connection: PooledConnection): void {
    const pooledConnection = this.connections.get(connection.id);
    if (pooledConnection) {
      // Close the agent
      pooledConnection.agent.close();
      
      // Remove from pool
      this.connections.delete(connection.id);
      this.totalDestroyed++;
    }
  }
  
  /**
   * Get pool statistics
   */
  getStats(): PoolStats {
    let active = 0;
    let idle = 0;
    
    for (const connection of this.connections.values()) {
      if (connection.inUse) {
        active++;
      } else {
        idle++;
      }
    }
    
    return {
      total: this.connections.size,
      active,
      idle,
      totalCreated: this.totalCreated,
      totalDestroyed: this.totalDestroyed,
      totalAcquired: this.totalAcquired,
      totalReleased: this.totalReleased,
    };
  }
  
  /**
   * Clean up stale connections
   */
  cleanupStaleConnections(): void {
    const now = Date.now();
    const staleThreshold = this.config.keepAliveTimeout;
    
    for (const [_id, connection] of this.connections.entries()) {
      // Only clean up idle connections
      if (!connection.inUse) {
        const idleTime = now - connection.lastUsed;
        if (idleTime > staleThreshold) {
          this.destroy(connection);
        }
      }
    }
  }
  
  /**
   * Shutdown the pool and close all connections
   */
  async shutdown(): Promise<void> {
    // Stop cleanup interval
    if (this.cleanupIntervalId) {
      clearInterval(this.cleanupIntervalId);
      this.cleanupIntervalId = undefined;
    }
    
    // Close all connections
    const closePromises: Promise<void>[] = [];
    for (const connection of this.connections.values()) {
      closePromises.push(connection.agent.close());
    }
    
    await Promise.all(closePromises);
    this.connections.clear();
  }
  
  /**
   * Find an idle connection in the pool
   */
  private findIdleConnection(): PooledConnection | undefined {
    for (const connection of this.connections.values()) {
      if (!connection.inUse) {
        return connection;
      }
    }
    return undefined;
  }
  
  /**
   * Create a new connection
   */
  private createConnection(temporary = false): PooledConnection {
    const id = `conn-${this.nextConnectionId++}`;
    
    // Create undici Agent with keep-alive
    const agent = new Agent({
      keepAliveTimeout: this.config.keepAliveTimeout,
      keepAliveMaxTimeout: this.config.keepAliveMaxTimeout,
      connections: this.config.maxSockets,
      pipelining: 1, // Enable HTTP pipelining
    });
    
    const connection: PooledConnection = {
      id,
      agent,
      lastUsed: Date.now(),
      requestCount: 0,
      inUse: true,
    };
    
    // Only add to pool if not temporary
    if (!temporary) {
      this.connections.set(id, connection);
      this.totalCreated++;
    }
    
    return connection;
  }
  
  /**
   * Start periodic cleanup of stale connections
   */
  private startCleanupInterval(): void {
    // Run cleanup every minute
    this.cleanupIntervalId = setInterval(() => {
      this.cleanupStaleConnections();
    }, 60000);
    
    // Don't prevent process from exiting
    if (this.cleanupIntervalId.unref) {
      this.cleanupIntervalId.unref();
    }
  }
}

/**
 * Create a connection pool with default configuration
 */
export function createConnectionPool(config?: Partial<ConnectionPoolConfig>): IConnectionPool {
  return new ConnectionPool(config);
}
