/**
 * Unit tests for Connection Pool
 * 
 * Tests the Object Pool pattern implementation for HTTP connection pooling
 * to ensure proper connection lifecycle management, reuse, and cleanup.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ConnectionPool, type ConnectionPoolConfig } from '../../src/performance/connection-pool.js';

describe('ConnectionPool', () => {
  let pool: ConnectionPool;

  beforeEach(() => {
    pool = new ConnectionPool({ poolSize: 5, keepAliveTimeout: 1000 });
  });

  afterEach(async () => {
    await pool.shutdown();
  });

  describe('Configuration', () => {
    it('should use provided configuration', () => {
      const customPool = new ConnectionPool({
        poolSize: 10,
        keepAliveTimeout: 5000,
        maxSockets: 100,
      });

      const stats = customPool.getStats();
      expect(stats.total).toBe(0); // No connections created yet

      customPool.shutdown();
    });

    it('should use default configuration when not provided', () => {
      const defaultPool = new ConnectionPool();
      const stats = defaultPool.getStats();
      
      expect(stats.total).toBe(0);
      expect(stats.active).toBe(0);
      expect(stats.idle).toBe(0);

      defaultPool.shutdown();
    });
  });

  describe('Connection Acquisition and Release', () => {
    it('should acquire a new connection when pool is empty', async () => {
      const connection = await pool.acquire();

      expect(connection).toBeDefined();
      expect(connection.id).toBeDefined();
      expect(connection.agent).toBeDefined();
      expect(connection.inUse).toBe(true);
      expect(connection.requestCount).toBe(0);

      const stats = pool.getStats();
      expect(stats.total).toBe(1);
      expect(stats.active).toBe(1);
      expect(stats.idle).toBe(0);
    });

    it('should release a connection back to the pool', async () => {
      const connection = await pool.acquire();
      
      pool.release(connection);

      const stats = pool.getStats();
      expect(stats.total).toBe(1);
      expect(stats.active).toBe(0);
      expect(stats.idle).toBe(1);
    });

    it('should increment request count on release', async () => {
      const connection = await pool.acquire();
      expect(connection.requestCount).toBe(0);

      pool.release(connection);
      
      // Get the connection again to check request count
      const sameConnection = await pool.acquire();
      expect(sameConnection.id).toBe(connection.id);
      expect(sameConnection.requestCount).toBe(1);
    });

    it('should update lastUsed timestamp on acquire and release', async () => {
      const connection = await pool.acquire();
      const firstTimestamp = connection.lastUsed;

      await new Promise(resolve => setTimeout(resolve, 10));
      
      pool.release(connection);
      const releaseTimestamp = connection.lastUsed;

      expect(releaseTimestamp).toBeGreaterThan(firstTimestamp);
    });
  });

  describe('Connection Reuse', () => {
    it('should reuse idle connections', async () => {
      const connection1 = await pool.acquire();
      pool.release(connection1);

      const connection2 = await pool.acquire();

      expect(connection2.id).toBe(connection1.id);
      expect(connection2.agent).toBe(connection1.agent);

      const stats = pool.getStats();
      expect(stats.total).toBe(1);
      expect(stats.totalCreated).toBe(1);
    });

    it('should create new connections when all are in use', async () => {
      const connections: Awaited<ReturnType<typeof pool.acquire>>[] = [];
      
      for (let i = 0; i < 3; i++) {
        connections.push(await pool.acquire());
      }

      const stats = pool.getStats();
      expect(stats.total).toBe(3);
      expect(stats.active).toBe(3);
      expect(stats.idle).toBe(0);

      // Clean up
      connections.forEach(conn => pool.release(conn));
    });

    it('should respect pool size limit', async () => {
      const smallPool = new ConnectionPool({ poolSize: 2 });
      const connections: Awaited<ReturnType<typeof smallPool.acquire>>[] = [];

      // Acquire more connections than pool size
      for (let i = 0; i < 5; i++) {
        connections.push(await smallPool.acquire());
      }

      const stats = smallPool.getStats();
      // Pool should only contain poolSize connections
      // Additional connections are temporary
      expect(stats.total).toBeLessThanOrEqual(2);

      // Clean up
      connections.forEach(conn => smallPool.release(conn));
      await smallPool.shutdown();
    });
  });

  describe('Connection Destruction', () => {
    it('should remove connection from pool when destroyed', async () => {
      const connection = await pool.acquire();
      
      pool.destroy(connection);

      const stats = pool.getStats();
      expect(stats.total).toBe(0);
      expect(stats.totalDestroyed).toBe(1);
    });

    it('should handle destroying non-existent connection gracefully', async () => {
      const connection = await pool.acquire();
      const fakeConnection = { ...connection, id: 'fake-id' };
      
      // Should not throw
      pool.destroy(fakeConnection);

      const stats = pool.getStats();
      expect(stats.total).toBe(1); // Original connection still there
    });

    it('should allow creating new connection after destruction', async () => {
      const connection1 = await pool.acquire();
      pool.destroy(connection1);

      const connection2 = await pool.acquire();

      expect(connection2.id).not.toBe(connection1.id);
      
      const stats = pool.getStats();
      expect(stats.total).toBe(1);
      expect(stats.totalCreated).toBe(2);
      expect(stats.totalDestroyed).toBe(1);
    });
  });

  describe('Pool Statistics', () => {
    it('should track total connections', async () => {
      await pool.acquire();
      await pool.acquire();
      await pool.acquire();

      const stats = pool.getStats();
      expect(stats.total).toBe(3);
    });

    it('should track active and idle connections', async () => {
      const conn1 = await pool.acquire();
      const conn2 = await pool.acquire();
      const conn3 = await pool.acquire();

      let stats = pool.getStats();
      expect(stats.active).toBe(3);
      expect(stats.idle).toBe(0);

      pool.release(conn1);
      pool.release(conn2);

      stats = pool.getStats();
      expect(stats.active).toBe(1);
      expect(stats.idle).toBe(2);
    });

    it('should track total created and destroyed', async () => {
      const conn1 = await pool.acquire();
      const conn2 = await pool.acquire();
      
      pool.destroy(conn1);

      const stats = pool.getStats();
      expect(stats.totalCreated).toBe(2);
      expect(stats.totalDestroyed).toBe(1);
    });

    it('should track total acquired and released', async () => {
      const conn1 = await pool.acquire();
      pool.release(conn1);
      
      const conn2 = await pool.acquire();
      pool.release(conn2);

      const stats = pool.getStats();
      expect(stats.totalAcquired).toBe(2);
      expect(stats.totalReleased).toBe(2);
    });
  });

  describe('Stale Connection Cleanup', () => {
    it('should remove stale idle connections', async () => {
      const shortTimeoutPool = new ConnectionPool({
        poolSize: 5,
        keepAliveTimeout: 100, // 100ms timeout
      });

      const connection = await shortTimeoutPool.acquire();
      shortTimeoutPool.release(connection);

      // Wait for connection to become stale
      await new Promise(resolve => setTimeout(resolve, 150));

      shortTimeoutPool.cleanupStaleConnections();

      const stats = shortTimeoutPool.getStats();
      expect(stats.total).toBe(0);
      expect(stats.totalDestroyed).toBe(1);

      await shortTimeoutPool.shutdown();
    });

    it('should not remove active connections during cleanup', async () => {
      const shortTimeoutPool = new ConnectionPool({
        poolSize: 5,
        keepAliveTimeout: 100,
      });

      const connection = await shortTimeoutPool.acquire();

      // Wait longer than timeout but keep connection active
      await new Promise(resolve => setTimeout(resolve, 150));

      shortTimeoutPool.cleanupStaleConnections();

      const stats = shortTimeoutPool.getStats();
      expect(stats.total).toBe(1);
      expect(stats.active).toBe(1);

      await shortTimeoutPool.shutdown();
    });

    it('should not remove recently used idle connections', async () => {
      const connection = await pool.acquire();
      pool.release(connection);

      // Cleanup immediately - connection should not be stale
      pool.cleanupStaleConnections();

      const stats = pool.getStats();
      expect(stats.total).toBe(1);
      expect(stats.idle).toBe(1);
    });
  });

  describe('Concurrent Access', () => {
    it('should handle multiple concurrent acquisitions', async () => {
      const promises = Array.from({ length: 10 }, () => pool.acquire());
      const connections = await Promise.all(promises);

      expect(connections).toHaveLength(10);
      
      const uniqueIds = new Set(connections.map(c => c.id));
      expect(uniqueIds.size).toBeGreaterThan(0);

      // Clean up
      connections.forEach(conn => pool.release(conn));
    });

    it('should handle concurrent acquire and release', async () => {
      const operations: Promise<unknown>[] = [];

      for (let i = 0; i < 20; i++) {
        operations.push(
          pool.acquire().then(conn => {
            // Simulate some work
            return new Promise(resolve => setTimeout(() => {
              pool.release(conn);
              resolve(conn);
            }, Math.random() * 50));
          })
        );
      }

      await Promise.all(operations);

      const stats = pool.getStats();
      expect(stats.active).toBe(0);
      expect(stats.totalAcquired).toBe(20);
      expect(stats.totalReleased).toBe(20);
    });

    it('should maintain pool integrity under concurrent stress', async () => {
      const iterations = 50;
      const operations: Promise<void>[] = [];

      for (let i = 0; i < iterations; i++) {
        operations.push(
          pool.acquire().then(async conn => {
            await new Promise(resolve => setTimeout(resolve, Math.random() * 10));
            pool.release(conn);
          })
        );
      }

      await Promise.all(operations);

      const stats = pool.getStats();
      expect(stats.active).toBe(0);
      expect(stats.total).toBeLessThanOrEqual(5); // Pool size limit
      expect(stats.totalAcquired).toBe(iterations);
      expect(stats.totalReleased).toBe(iterations);
    });
  });

  describe('Shutdown', () => {
    it('should close all connections on shutdown', async () => {
      await pool.acquire();
      await pool.acquire();
      await pool.acquire();

      await pool.shutdown();

      const stats = pool.getStats();
      expect(stats.total).toBe(0);
    });

    it('should handle shutdown with active connections', async () => {
      const conn1 = await pool.acquire();
      const conn2 = await pool.acquire();

      // Don't release - keep them active
      await pool.shutdown();

      const stats = pool.getStats();
      expect(stats.total).toBe(0);
    });

    it('should handle shutdown of empty pool', async () => {
      const emptyPool = new ConnectionPool();
      
      await expect(emptyPool.shutdown()).resolves.not.toThrow();
      
      const stats = emptyPool.getStats();
      expect(stats.total).toBe(0);
    });
  });
});
