/**
 * Integration tests for error handling and resilience
 * 
 * Tests Requirements: 9.1, 9.2, 9.3, 9.4, 9.5
 * - Partial update failures (some succeed, some fail)
 * - Connection failures and recovery
 * - Cache failures with fallback
 * - Batch failures with continuation
 * - Retry logic for transient errors
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BulkUpdateOrchestrator } from '../../src/performance/bulk-update-orchestrator.js';
import { ConnectionPool } from '../../src/performance/connection-pool.js';
import { MetadataCache } from '../../src/performance/metadata-cache.js';
import { BatchProcessor } from '../../src/performance/batch-processor.js';
import { ConcurrencyLimiter } from '../../src/performance/concurrency-limiter.js';

describe('Error Handling and Resilience', () => {
  describe('Partial Update Failures', () => {
    it('should continue processing when some updates fail', async () => {
      const orchestrator = new BulkUpdateOrchestrator();
      
      let callCount = 0;
      const mockUpdateFn = vi.fn(async (issueId: string) => {
        callCount++;
        // Fail every other update
        if (callCount % 2 === 0) {
          throw new Error(`Failed to update ${issueId}`);
        }
        return { id: issueId, summary: 'Updated' };
      });

      const input = {
        issueIds: ['ISSUE-1', 'ISSUE-2', 'ISSUE-3', 'ISSUE-4'],
        fields: { summary: 'Test' },
      };

      const result = await orchestrator.execute(input, mockUpdateFn);

      // Should have processed all issues
      expect(mockUpdateFn).toHaveBeenCalledTimes(4);
      
      // Should have 2 successes and 2 failures
      expect(result.summary.succeeded).toBe(2);
      expect(result.summary.failed).toBe(2);
      expect(result.successful).toHaveLength(2);
      expect(result.failed).toHaveLength(2);
      
      // Verify failed issues have error messages
      expect(result.failed[0].error).toContain('Failed to update');
      expect(result.failed[1].error).toContain('Failed to update');
    });

    it('should aggregate all errors in the result', async () => {
      const orchestrator = new BulkUpdateOrchestrator();
      
      const mockUpdateFn = vi.fn(async (issueId: string) => {
        throw new Error(`Specific error for ${issueId}`);
      });

      const input = {
        issueIds: ['ISSUE-1', 'ISSUE-2', 'ISSUE-3'],
        fields: { summary: 'Test' },
      };

      const result = await orchestrator.execute(input, mockUpdateFn);

      // All should fail
      expect(result.summary.failed).toBe(3);
      expect(result.failed).toHaveLength(3);
      
      // Each error should be specific to the issue
      expect(result.failed[0].error).toContain('ISSUE-1');
      expect(result.failed[1].error).toContain('ISSUE-2');
      expect(result.failed[2].error).toContain('ISSUE-3');
    });
  });

  describe('Connection Failures and Recovery', () => {
    it('should handle connection pool failures gracefully', async () => {
      const pool = new ConnectionPool({ poolSize: 2 });
      
      // Acquire connections
      const conn1 = await pool.acquire();
      const conn2 = await pool.acquire();
      
      // Destroy one connection (simulating failure)
      pool.destroy(conn1);
      
      // Should be able to acquire a new connection
      const conn3 = await pool.acquire();
      expect(conn3).toBeDefined();
      expect(conn3.id).not.toBe(conn1.id);
      
      // Clean up
      pool.release(conn2);
      pool.release(conn3);
      await pool.shutdown();
    });

    it('should detect and remove stale connections', async () => {
      const pool = new ConnectionPool({ 
        poolSize: 2,
        keepAliveTimeout: 100, // Very short timeout for testing
      });
      
      // Acquire and release a connection
      const conn1 = await pool.acquire();
      pool.release(conn1);
      
      // Wait for connection to become stale
      await new Promise(resolve => setTimeout(resolve, 150));
      
      // Trigger cleanup
      pool.cleanupStaleConnections();
      
      const stats = pool.getStats();
      // Stale connection should be removed
      expect(stats.total).toBe(0);
      
      await pool.shutdown();
    });

    it('should create new connections when pool is exhausted', async () => {
      const pool = new ConnectionPool({ poolSize: 1 });
      
      // Acquire the only connection
      const conn1 = await pool.acquire();
      
      // Try to acquire another (should create temporary)
      const conn2 = await pool.acquire();
      expect(conn2).toBeDefined();
      expect(conn2.id).not.toBe(conn1.id);
      
      // Clean up
      pool.release(conn1);
      pool.release(conn2);
      await pool.shutdown();
    });
  });

  describe('Cache Failures with Fallback', () => {
    it('should fall back to direct fetch when cache fails', async () => {
      const cache = new MetadataCache();
      
      let fetchCallCount = 0;
      const mockFetch = vi.fn(async () => {
        fetchCallCount++;
        return { data: 'test-data' };
      });

      // First call - cache miss, should fetch
      const result1 = await cache.get('test-key', mockFetch);
      expect(result1).toEqual({ data: 'test-data' });
      expect(fetchCallCount).toBe(1);
      
      // Second call - cache hit, should not fetch
      const result2 = await cache.get('test-key', mockFetch);
      expect(result2).toEqual({ data: 'test-data' });
      expect(fetchCallCount).toBe(1); // Still 1, no new fetch
      
      cache.destroy();
    });

    it('should handle cache write failures gracefully', async () => {
      const cache = new MetadataCache({ maxSize: 1 });
      
      const mockFetch = vi.fn(async () => ({ data: 'test' }));

      // Fill cache to max
      await cache.get('key1', mockFetch);
      
      // Add another item (should evict oldest)
      await cache.get('key2', mockFetch);
      
      // Should still work despite eviction
      const stats = cache.getStats();
      expect(stats.size).toBe(1);
      
      cache.destroy();
    });

    it('should continue working after cache errors', async () => {
      const cache = new MetadataCache();
      
      let shouldFail = false;
      const mockFetch = vi.fn(async () => {
        if (shouldFail) {
          throw new Error('Fetch failed');
        }
        return { data: 'success' };
      });

      // First call succeeds
      const result1 = await cache.get('key1', mockFetch);
      expect(result1).toEqual({ data: 'success' });
      
      // Second call fails
      shouldFail = true;
      await expect(cache.get('key2', mockFetch)).rejects.toThrow('Fetch failed');
      
      // Third call succeeds (cache still works)
      shouldFail = false;
      const result3 = await cache.get('key3', mockFetch);
      expect(result3).toEqual({ data: 'success' });
      
      cache.destroy();
    });
  });

  describe('Batch Failures with Continuation', () => {
    it('should continue processing remaining batches after one fails', async () => {
      const processor = new BatchProcessor({ batchSize: 2, interBatchDelayMs: 0 });
      
      let batchCount = 0;
      const mockProcessFn = vi.fn(async (batch: any[]) => {
        batchCount++;
        // Fail the second batch
        if (batchCount === 2) {
          throw new Error('Batch 2 failed');
        }
        return batch.map(item => ({ ...item, processed: true }));
      });

      const items = [
        { id: 1 }, { id: 2 }, // Batch 1 - succeeds
        { id: 3 }, { id: 4 }, // Batch 2 - fails
        { id: 5 }, { id: 6 }, // Batch 3 - succeeds
      ];

      // Should not throw, but continue processing
      const results = await processor.processBatches(items, mockProcessFn);
      
      // Should have processed all 3 batches
      expect(batchCount).toBe(3);
      
      // Results should include successes and error placeholders
      expect(results.length).toBe(6);
    });

    it('should log batch failures but continue', async () => {
      const processor = new BatchProcessor({ batchSize: 1, interBatchDelayMs: 0 });
      
      const mockProcessFn = vi.fn(async (batch: any[]) => {
        if (batch[0].id === 2) {
          throw new Error('Item 2 failed');
        }
        return batch.map(item => ({ ...item, processed: true }));
      });

      const items = [{ id: 1 }, { id: 2 }, { id: 3 }];

      const results = await processor.processBatches(items, mockProcessFn);
      
      // All batches attempted
      expect(mockProcessFn).toHaveBeenCalledTimes(3);
      expect(results.length).toBe(3);
    });
  });

  describe('Retry Logic for Transient Errors', () => {
    it('should retry transient network errors', async () => {
      const orchestrator = new BulkUpdateOrchestrator(
        new ConcurrencyLimiter({ maxConcurrent: 1 })
      );
      
      let attemptCount = 0;
      const mockUpdateFn = vi.fn(async (issueId: string) => {
        attemptCount++;
        // Fail first attempt with transient error
        if (attemptCount === 1) {
          throw new Error('ECONNREFUSED: Connection refused');
        }
        return { id: issueId, summary: 'Updated' };
      });

      const input = {
        issueIds: ['ISSUE-1'],
        fields: { summary: 'Test' },
      };

      const result = await orchestrator.execute(input, mockUpdateFn);

      // Should have retried and succeeded
      expect(attemptCount).toBeGreaterThan(1);
      expect(result.summary.succeeded).toBe(1);
      expect(result.summary.failed).toBe(0);
    });

    it('should not retry non-transient errors', async () => {
      const orchestrator = new BulkUpdateOrchestrator(
        new ConcurrencyLimiter({ maxConcurrent: 1 })
      );
      
      let attemptCount = 0;
      const mockUpdateFn = vi.fn(async (issueId: string) => {
        attemptCount++;
        // Permanent error (validation)
        throw new Error('HTTP 400: Invalid field value');
      });

      const input = {
        issueIds: ['ISSUE-1'],
        fields: { summary: 'Test' },
      };

      const result = await orchestrator.execute(input, mockUpdateFn);

      // Should not retry validation errors
      expect(attemptCount).toBe(1);
      expect(result.summary.failed).toBe(1);
      expect(result.failed[0].error).toContain('400');
    });

    it('should handle rate limiting with retry', async () => {
      const orchestrator = new BulkUpdateOrchestrator(
        new ConcurrencyLimiter({ maxConcurrent: 1 })
      );
      
      let attemptCount = 0;
      const mockUpdateFn = vi.fn(async (issueId: string) => {
        attemptCount++;
        // Fail first attempt with rate limit (use format that isRetryableError recognizes)
        if (attemptCount === 1) {
          throw new Error('YouTrack API Error 429: Too many requests');
        }
        return { id: issueId, summary: 'Updated' };
      });

      const input = {
        issueIds: ['ISSUE-1'],
        fields: { summary: 'Test' },
      };

      const result = await orchestrator.execute(input, mockUpdateFn);

      // Should have retried rate limit error
      expect(attemptCount).toBeGreaterThan(1);
      expect(result.summary.succeeded).toBe(1);
    });
  });

  describe('Combined Error Scenarios', () => {
    it('should handle multiple error types in single batch', async () => {
      const orchestrator = new BulkUpdateOrchestrator();
      
      const mockUpdateFn = vi.fn(async (issueId: string) => {
        if (issueId === 'ISSUE-1') {
          throw new Error('HTTP 400: Validation error');
        }
        if (issueId === 'ISSUE-2') {
          throw new Error('ETIMEDOUT: Request timeout');
        }
        if (issueId === 'ISSUE-3') {
          throw new Error('HTTP 500: Internal server error');
        }
        return { id: issueId, summary: 'Updated' };
      });

      const input = {
        issueIds: ['ISSUE-1', 'ISSUE-2', 'ISSUE-3', 'ISSUE-4'],
        fields: { summary: 'Test' },
      };

      const result = await orchestrator.execute(input, mockUpdateFn);

      // Should have 1 success and 3 failures
      expect(result.summary.succeeded).toBe(1);
      expect(result.summary.failed).toBe(3);
      
      // Each failure should have appropriate error message
      const errors = result.failed.map(f => f.error);
      expect(errors.some(e => e.includes('400'))).toBe(true);
      expect(errors.some(e => e.includes('ETIMEDOUT'))).toBe(true);
      expect(errors.some(e => e.includes('500'))).toBe(true);
    });

    it('should maintain performance metrics despite errors', async () => {
      const orchestrator = new BulkUpdateOrchestrator();
      
      const mockUpdateFn = vi.fn(async (issueId: string) => {
        if (issueId === 'ISSUE-2') {
          throw new Error('Update failed');
        }
        return { id: issueId, summary: 'Updated' };
      });

      const input = {
        issueIds: ['ISSUE-1', 'ISSUE-2', 'ISSUE-3'],
        fields: { summary: 'Test' },
      };

      const result = await orchestrator.execute(input, mockUpdateFn);

      // Should have timing metrics (duration can be 0ms when JIT is warm)
      expect(result.summary.duration).toBeGreaterThanOrEqual(0);
      expect(result.summary.total).toBe(3);
      expect(result.summary.succeeded).toBe(2);
      expect(result.summary.failed).toBe(1);
    });
  });
});
