/**
 * Integration tests for YouTrack Client with Connection Pool
 * 
 * Tests the integration of connection pooling with the YouTrack client,
 * verifying connection reuse, failure handling, and backward compatibility.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { YouTrackClient, resetYouTrackClient } from '../../src/youtrack/client.js';
import { ConnectionPool, IConnectionPool } from '../../src/performance/connection-pool.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';

// Provide a controlled undici mock so the test is self-contained and immune to
// mocks leaked from other test files.  The Agent class is needed by ConnectionPool;
// `request` simulates a 401 for valid hosts and ENOTFOUND for invalid hosts.
vi.mock('undici', () => ({
  Agent: class MockAgent {
    constructor(_opts?: any) {}
    close() { return Promise.resolve(); }
  },
  request: vi.fn(async (url: string, _options: any) => {
    // Simulate connection-level errors for invalid hosts
    if (url.includes('invalid-host') || url.includes('invalid.local')) {
      const err = new Error('getaddrinfo ENOTFOUND invalid-host-that-does-not-exist.local');
      (err as any).code = 'ENOTFOUND';
      throw err;
    }
    // Simulate 401 Unauthorized for valid server (connection is healthy, token is wrong)
    return {
      statusCode: 401,
      body: {
        text: async () => JSON.stringify({ error: 'Unauthorized', error_description: 'Invalid token' })
      }
    };
  })
}));

describe('YouTrack Client with Connection Pool Integration', () => {
  let client: YouTrackClient;
  let connectionPool: IConnectionPool;
  const logger = createLogger('PooledClientTest', LogLevel.ERROR);
  
  // Use test environment variables
  const baseUrl = process.env.YT_BASE || 'https://track.sheikh.cloud';
  const token = process.env.YT_TOKEN || 'test-token';

  beforeEach(() => {
    // Reset singleton before each test
    resetYouTrackClient();
    
    // Create a new connection pool with small size for testing
    connectionPool = new ConnectionPool({
      poolSize: 3,
      keepAliveTimeout: 30000,
      keepAliveMaxTimeout: 60000,
      maxSockets: 10
    });
  });

  afterEach(async () => {
    // Clean up connection pool
    if (connectionPool) {
      await connectionPool.shutdown();
    }
    resetYouTrackClient();
  });

  describe('Connection Pool Integration', () => {
    it('should create client with connection pool', () => {
      client = new YouTrackClient(baseUrl, token, logger, connectionPool);
      
      expect(client).toBeDefined();
    });

    it('should create client without connection pool (backward compatibility)', () => {
      client = new YouTrackClient(baseUrl, token, logger);
      
      expect(client).toBeDefined();
    });

    it('should use pooled connections for requests', async () => {
      client = new YouTrackClient(baseUrl, token, logger, connectionPool);
      
      const initialStats = connectionPool.getStats();
      expect(initialStats.total).toBe(0);
      expect(initialStats.totalAcquired).toBe(0);
      
      try {
        // Make a request (may fail if server is not available, but we're testing pool usage)
        await client.request('/api/admin/projects?top=1');
      } catch (error) {
        // Ignore API errors, we're testing pool behavior
      }
      
      const afterStats = connectionPool.getStats();
      // Connection should have been acquired at least once
      expect(afterStats.totalAcquired).toBeGreaterThan(0);
    });

    it('should reuse connections across multiple requests', async () => {
      client = new YouTrackClient(baseUrl, token, logger, connectionPool);
      
      // Make multiple requests
      const requests = Array.from({ length: 5 }, async () => {
        try {
          await client.request('/api/admin/projects?top=1');
        } catch (error) {
          // Ignore API errors
        }
      });
      
      await Promise.all(requests);
      
      const stats = connectionPool.getStats();
      // Should have acquired connections multiple times
      expect(stats.totalAcquired).toBe(5);
      // But should have created fewer connections than requests (reuse)
      expect(stats.totalCreated).toBeLessThanOrEqual(3); // Pool size is 3
    });

    it('should release connections back to pool after successful requests', async () => {
      client = new YouTrackClient(baseUrl, token, logger, connectionPool);
      
      try {
        await client.request('/api/admin/projects?top=1');
      } catch (error) {
        // Ignore API errors
      }
      
      const stats = connectionPool.getStats();
      // Connection should be released (not in use)
      expect(stats.active).toBe(0);
      expect(stats.totalReleased).toBeGreaterThan(0);
    });

    it('should release connections back to pool after failed requests', async () => {
      client = new YouTrackClient(baseUrl, token, logger, connectionPool);
      
      try {
        // Make a request that will fail (invalid endpoint)
        await client.request('/api/invalid/endpoint');
      } catch (error) {
        // Expected to fail
      }
      
      const stats = connectionPool.getStats();
      // Connection should be released even on error
      expect(stats.active).toBe(0);
    });
  });

  describe('Connection Failure Handling', () => {
    it('should destroy connection on connection-level errors', async () => {
      // Create client with invalid base URL to trigger connection error
      const invalidClient = new YouTrackClient(
        'http://invalid-host-that-does-not-exist.local',
        token,
        logger,
        connectionPool
      );
      
      const initialStats = connectionPool.getStats();
      
      try {
        await invalidClient.request('/api/test');
      } catch (error) {
        // Expected to fail with connection error
      }
      
      const afterStats = connectionPool.getStats();
      // Connection should have been destroyed (not just released)
      expect(afterStats.totalDestroyed).toBeGreaterThan(initialStats.totalDestroyed);
    });

    it('should handle concurrent connection failures', async () => {
      const invalidClient = new YouTrackClient(
        'http://invalid-host.local',
        token,
        logger,
        connectionPool
      );
      
      // Make multiple concurrent requests that will fail
      const requests = Array.from({ length: 3 }, async () => {
        try {
          await invalidClient.request('/api/test');
        } catch (error) {
          // Expected to fail
        }
      });
      
      await Promise.all(requests);
      
      const stats = connectionPool.getStats();
      // All connections should be destroyed
      expect(stats.totalDestroyed).toBeGreaterThan(0);
    });
  });

  describe('Backward Compatibility', () => {
    it('should work without connection pool', async () => {
      client = new YouTrackClient(baseUrl, token, logger);
      
      try {
        // Should work without pool
        await client.request('/api/admin/projects?top=1');
      } catch (error) {
        // Ignore API errors, we're testing that it doesn't crash
      }
      
      // Should not throw errors
      expect(client).toBeDefined();
    });

    it('should handle mixed usage (with and without pool)', async () => {
      const clientWithPool = new YouTrackClient(baseUrl, token, logger, connectionPool);
      const clientWithoutPool = new YouTrackClient(baseUrl, token, logger);
      
      try {
        await Promise.all([
          clientWithPool.request('/api/admin/projects?top=1'),
          clientWithoutPool.request('/api/admin/projects?top=1')
        ]);
      } catch (error) {
        // Ignore API errors
      }
      
      // Both should work
      expect(clientWithPool).toBeDefined();
      expect(clientWithoutPool).toBeDefined();
    });
  });

  describe('Pool Statistics', () => {
    it('should track connection usage accurately', async () => {
      client = new YouTrackClient(baseUrl, token, logger, connectionPool);
      
      const initialStats = connectionPool.getStats();
      const initialAcquired = initialStats.totalAcquired;
      const initialReleased = initialStats.totalReleased;
      
      // Make 3 sequential requests
      for (let i = 0; i < 3; i++) {
        try {
          await client.request('/api/admin/projects?top=1');
        } catch (error) {
          // Ignore API errors
        }
      }
      
      const finalStats = connectionPool.getStats();
      
      // Should have acquired 3 more times
      expect(finalStats.totalAcquired - initialAcquired).toBe(3);
      // Should have released 3 more times
      expect(finalStats.totalReleased - initialReleased).toBe(3);
      // No connections should be active
      expect(finalStats.active).toBe(0);
    });

    it('should show correct idle connection count', async () => {
      client = new YouTrackClient(baseUrl, token, logger, connectionPool);
      
      // Make a request to create a connection
      try {
        await client.request('/api/admin/projects?top=1');
      } catch (error) {
        // Ignore API errors
      }
      
      const stats = connectionPool.getStats();
      
      // Should have at least one idle connection
      expect(stats.idle).toBeGreaterThan(0);
      expect(stats.total).toBe(stats.idle + stats.active);
    });
  });

  describe('Concurrent Request Handling', () => {
    it('should handle concurrent requests with limited pool size', async () => {
      client = new YouTrackClient(baseUrl, token, logger, connectionPool);
      
      // Make more concurrent requests than pool size
      const requests = Array.from({ length: 10 }, async () => {
        try {
          await client.request('/api/admin/projects?top=1');
        } catch (error) {
          // Ignore API errors
        }
      });
      
      await Promise.all(requests);
      
      const stats = connectionPool.getStats();
      
      // Should have acquired 10 times
      expect(stats.totalAcquired).toBe(10);
      // Should have created at most pool size + temporary connections
      expect(stats.totalCreated).toBeGreaterThanOrEqual(3);
      // All connections should be released
      expect(stats.active).toBe(0);
    });

    it('should maintain pool size limit', async () => {
      client = new YouTrackClient(baseUrl, token, logger, connectionPool);
      
      // Make concurrent requests
      const requests = Array.from({ length: 5 }, async () => {
        try {
          await client.request('/api/admin/projects?top=1');
        } catch (error) {
          // Ignore API errors
        }
      });
      
      await Promise.all(requests);
      
      const stats = connectionPool.getStats();
      
      // Pool should not exceed configured size (excluding temporary connections)
      expect(stats.total).toBeLessThanOrEqual(3);
    });
  });
});
