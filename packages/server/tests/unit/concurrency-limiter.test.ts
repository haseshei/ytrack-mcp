/**
 * Unit tests for Concurrency Limiter
 * 
 * Tests the semaphore-based concurrency control implementation
 * to ensure it properly limits concurrent operations and manages queues.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConcurrencyLimiter, type ConcurrencyConfig } from '../../src/performance/concurrency-limiter.js';

describe('ConcurrencyLimiter', () => {
  let limiter: ConcurrencyLimiter;

  beforeEach(() => {
    limiter = new ConcurrencyLimiter({ maxConcurrent: 5 });
  });

  describe('Configuration', () => {
    it('should use provided configuration', () => {
      const config = limiter.getConfig();
      expect(config.maxConcurrent).toBe(5);
    });

    it('should use default configuration when not provided', () => {
      const defaultLimiter = new ConcurrencyLimiter();
      const config = defaultLimiter.getConfig();
      expect(config.maxConcurrent).toBeGreaterThan(0);
    });
  });

  describe('Concurrency Control', () => {
    it('should execute functions immediately when under limit', async () => {
      const results: number[] = [];
      
      const promises = [
        limiter.execute(async () => { results.push(1); return 1; }),
        limiter.execute(async () => { results.push(2); return 2; }),
        limiter.execute(async () => { results.push(3); return 3; }),
      ];

      await Promise.all(promises);
      
      expect(results).toHaveLength(3);
      expect(results).toContain(1);
      expect(results).toContain(2);
      expect(results).toContain(3);
    });

    it('should limit concurrent executions to maxConcurrent', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 2 });
      let activeCount = 0;
      let maxActive = 0;

      const createTask = () => limiter.execute(async () => {
        activeCount++;
        maxActive = Math.max(maxActive, activeCount);
        await new Promise(resolve => setTimeout(resolve, 50));
        activeCount--;
      });

      const promises = Array.from({ length: 10 }, () => createTask());
      await Promise.all(promises);

      expect(maxActive).toBe(2);
    });

    it('should queue requests when at capacity', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 2 });
      const delays: Promise<void>[] = [];
      let resolvers: Array<() => void> = [];

      // Create 2 tasks that will block
      for (let i = 0; i < 2; i++) {
        const promise = new Promise<void>(resolve => {
          resolvers.push(resolve);
        });
        delays.push(promise);
        limiter.execute(() => promise);
      }

      // Wait a bit for tasks to start
      await new Promise(resolve => setTimeout(resolve, 10));

      // Now add more tasks - these should be queued
      const queuedPromises = [
        limiter.execute(async () => 'queued1'),
        limiter.execute(async () => 'queued2'),
      ];

      // Check queue depth
      expect(limiter.getQueueDepth()).toBe(2);
      expect(limiter.getActiveCount()).toBe(2);

      // Release the blocking tasks
      resolvers.forEach(resolve => resolve());
      
      // Wait for queued tasks to complete
      const results = await Promise.all(queuedPromises);
      
      expect(results).toEqual(['queued1', 'queued2']);
      expect(limiter.getQueueDepth()).toBe(0);
    });

    it('should process queue in FIFO order', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 1 });
      const results: number[] = [];
      let resolver: (() => void) | null = null;

      // Block the limiter with first task
      const blockingPromise = new Promise<void>(resolve => {
        resolver = resolve;
      });
      limiter.execute(() => blockingPromise);

      // Wait for task to start
      await new Promise(resolve => setTimeout(resolve, 10));

      // Queue multiple tasks
      const promises = [
        limiter.execute(async () => { results.push(1); return 1; }),
        limiter.execute(async () => { results.push(2); return 2; }),
        limiter.execute(async () => { results.push(3); return 3; }),
      ];

      // Release the blocking task
      resolver!();
      
      await Promise.all(promises);

      // Results should be in FIFO order
      expect(results).toEqual([1, 2, 3]);
    });
  });

  describe('Metrics', () => {
    it('should track active request count', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 3 });
      let resolver: (() => void) | null = null;

      const blockingPromise = new Promise<void>(resolve => {
        resolver = resolve;
      });

      // Start 3 tasks
      limiter.execute(() => blockingPromise);
      limiter.execute(() => blockingPromise);
      limiter.execute(() => blockingPromise);

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(limiter.getActiveCount()).toBe(3);

      resolver!();
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(limiter.getActiveCount()).toBe(0);
    });

    it('should track queue depth accurately', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 1 });
      let resolver: (() => void) | null = null;

      const blockingPromise = new Promise<void>(resolve => {
        resolver = resolve;
      });

      // Block with first task
      limiter.execute(() => blockingPromise);
      await new Promise(resolve => setTimeout(resolve, 10));

      // Queue 5 more tasks
      const promises = Array.from({ length: 5 }, (_, i) => 
        limiter.execute(async () => i)
      );

      expect(limiter.getQueueDepth()).toBe(5);

      // Release and wait for completion
      resolver!();
      await Promise.all(promises);

      expect(limiter.getQueueDepth()).toBe(0);
    });
  });

  describe('Error Handling', () => {
    it('should handle errors in executed functions', async () => {
      const error = new Error('Test error');
      
      await expect(
        limiter.execute(async () => {
          throw error;
        })
      ).rejects.toThrow('Test error');
    });

    it('should continue processing queue after error', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 1 });
      const results: number[] = [];
      let resolver: (() => void) | null = null;

      const blockingPromise = new Promise<void>(resolve => {
        resolver = resolve;
      });

      // Block with first task
      limiter.execute(() => blockingPromise);
      await new Promise(resolve => setTimeout(resolve, 10));

      // Queue tasks including one that will fail
      const promises = [
        limiter.execute(async () => { results.push(1); return 1; }),
        limiter.execute(async () => { throw new Error('Failed'); }),
        limiter.execute(async () => { results.push(3); return 3; }),
      ];

      // Release blocking task
      resolver!();

      // Wait for all to complete (one will reject)
      const settled = await Promise.allSettled(promises);

      expect(settled[0].status).toBe('fulfilled');
      expect(settled[1].status).toBe('rejected');
      expect(settled[2].status).toBe('fulfilled');
      expect(results).toEqual([1, 3]);
    });

    it('should release slot even when function throws', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 1 });

      try {
        await limiter.execute(async () => {
          throw new Error('Test error');
        });
      } catch {
        // Expected
      }

      expect(limiter.getActiveCount()).toBe(0);

      // Should be able to execute another task
      const result = await limiter.execute(async () => 'success');
      expect(result).toBe('success');
    });
  });

  describe('Concurrent Access', () => {
    it('should handle high concurrency correctly', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 10 });
      const taskCount = 100;
      const results: number[] = [];

      const promises = Array.from({ length: taskCount }, (_, i) =>
        limiter.execute(async () => {
          await new Promise(resolve => setTimeout(resolve, Math.random() * 10));
          results.push(i);
          return i;
        })
      );

      await Promise.all(promises);

      expect(results).toHaveLength(taskCount);
      expect(new Set(results).size).toBe(taskCount);
    });
  });
});
