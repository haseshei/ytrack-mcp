/**
 * Unit tests for Batch Processor
 * 
 * Tests the batch processing implementation with strategy pattern
 * to ensure proper batch division, delay timing, and result aggregation.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { 
  BatchProcessor, 
  FixedBatchStrategy,
  type BatchConfig,
  type IBatchStrategy 
} from '../../src/performance/batch-processor.js';

describe('BatchProcessor', () => {
  describe('Configuration', () => {
    it('should use provided configuration', () => {
      const config: BatchConfig = {
        batchSize: 25,
        interBatchDelayMs: 100,
      };
      const processor = new BatchProcessor(config);
      
      const actualConfig = processor.getConfig();
      expect(actualConfig.batchSize).toBe(25);
      expect(actualConfig.interBatchDelayMs).toBe(100);
    });

    it('should use default configuration when not provided', () => {
      const processor = new BatchProcessor();
      const config = processor.getConfig();
      
      expect(config.batchSize).toBeGreaterThan(0);
      expect(config.interBatchDelayMs).toBeGreaterThanOrEqual(0);
    });

    it('should allow partial configuration override', () => {
      const processor = new BatchProcessor({ batchSize: 30 });
      const config = processor.getConfig();
      
      expect(config.batchSize).toBe(30);
      expect(config.interBatchDelayMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Batch Division', () => {
    it('should process all items in a single batch when under batch size', async () => {
      const processor = new BatchProcessor({ batchSize: 50 });
      const items = Array.from({ length: 30 }, (_, i) => i);
      const batches: number[][] = [];

      await processor.processBatches(items, async (batch) => {
        batches.push([...batch]);
        return batch.map(x => x * 2);
      });

      expect(batches).toHaveLength(1);
      expect(batches[0]).toHaveLength(30);
    });

    it('should divide items into multiple batches when over batch size', async () => {
      const processor = new BatchProcessor({ batchSize: 25 });
      const items = Array.from({ length: 100 }, (_, i) => i);
      const batches: number[][] = [];

      await processor.processBatches(items, async (batch) => {
        batches.push([...batch]);
        return batch.map(x => x * 2);
      });

      expect(batches).toHaveLength(4);
      expect(batches[0]).toHaveLength(25);
      expect(batches[1]).toHaveLength(25);
      expect(batches[2]).toHaveLength(25);
      expect(batches[3]).toHaveLength(25);
    });

    it('should handle uneven batch sizes correctly', async () => {
      const processor = new BatchProcessor({ batchSize: 30 });
      const items = Array.from({ length: 75 }, (_, i) => i);
      const batches: number[][] = [];

      await processor.processBatches(items, async (batch) => {
        batches.push([...batch]);
        return batch.map(x => x * 2);
      });

      expect(batches).toHaveLength(3);
      expect(batches[0]).toHaveLength(30);
      expect(batches[1]).toHaveLength(30);
      expect(batches[2]).toHaveLength(15); // Last batch is smaller
    });

    it('should handle empty input', async () => {
      const processor = new BatchProcessor({ batchSize: 25 });
      const items: number[] = [];
      const batches: number[][] = [];

      const results = await processor.processBatches(items, async (batch) => {
        batches.push([...batch]);
        return batch;
      });

      expect(batches).toHaveLength(0);
      expect(results).toHaveLength(0);
    });

    it('should handle single item', async () => {
      const processor = new BatchProcessor({ batchSize: 25 });
      const items = [42];
      const batches: number[][] = [];

      const results = await processor.processBatches(items, async (batch) => {
        batches.push([...batch]);
        return batch;
      });

      expect(batches).toHaveLength(1);
      expect(batches[0]).toEqual([42]);
      expect(results).toEqual([42]);
    });
  });

  describe('Inter-Batch Delay', () => {
    it('should apply delay between batches', async () => {
      const processor = new BatchProcessor({ 
        batchSize: 10, 
        interBatchDelayMs: 50 
      });
      const items = Array.from({ length: 30 }, (_, i) => i);
      const timestamps: number[] = [];

      const startTime = Date.now();
      await processor.processBatches(items, async (batch) => {
        timestamps.push(Date.now() - startTime);
        return batch;
      });

      // Should have 3 batches
      expect(timestamps).toHaveLength(3);
      
      // First batch should start immediately (within 10ms)
      expect(timestamps[0]).toBeLessThan(10);
      
      // Second batch should be delayed by ~50ms
      expect(timestamps[1]).toBeGreaterThanOrEqual(40);
      expect(timestamps[1]).toBeLessThan(100);
      
      // Third batch should be delayed by ~100ms total
      expect(timestamps[2]).toBeGreaterThanOrEqual(90);
      expect(timestamps[2]).toBeLessThan(150);
    });

    it('should not delay after the last batch', async () => {
      const processor = new BatchProcessor({ 
        batchSize: 10, 
        interBatchDelayMs: 100 
      });
      const items = Array.from({ length: 20 }, (_, i) => i);

      const startTime = Date.now();
      await processor.processBatches(items, async (batch) => batch);
      const totalTime = Date.now() - startTime;

      // Should have 2 batches with 1 delay between them
      // Total time should be ~100ms (one delay), not 200ms (two delays)
      expect(totalTime).toBeGreaterThanOrEqual(90);
      expect(totalTime).toBeLessThan(150);
    });

    it('should work with zero delay', async () => {
      const processor = new BatchProcessor({ 
        batchSize: 10, 
        interBatchDelayMs: 0 
      });
      const items = Array.from({ length: 30 }, (_, i) => i);

      const startTime = Date.now();
      await processor.processBatches(items, async (batch) => batch);
      const totalTime = Date.now() - startTime;

      // Should complete quickly with no delays
      expect(totalTime).toBeLessThan(50);
    });
  });

  describe('Result Aggregation', () => {
    it('should aggregate results from all batches', async () => {
      const processor = new BatchProcessor({ batchSize: 25 });
      const items = Array.from({ length: 100 }, (_, i) => i);

      const results = await processor.processBatches(items, async (batch) => {
        return batch.map(x => x * 2);
      });

      expect(results).toHaveLength(100);
      expect(results[0]).toBe(0);
      expect(results[50]).toBe(100);
      expect(results[99]).toBe(198);
    });

    it('should maintain order of results across batches', async () => {
      const processor = new BatchProcessor({ batchSize: 10 });
      const items = Array.from({ length: 35 }, (_, i) => i);

      const results = await processor.processBatches(items, async (batch) => {
        return batch.map(x => ({ original: x, doubled: x * 2 }));
      });

      expect(results).toHaveLength(35);
      for (let i = 0; i < 35; i++) {
        expect(results[i].original).toBe(i);
        expect(results[i].doubled).toBe(i * 2);
      }
    });

    it('should handle different result types', async () => {
      const processor = new BatchProcessor({ batchSize: 20 });
      const items = Array.from({ length: 50 }, (_, i) => i);

      const results = await processor.processBatches(items, async (batch) => {
        return batch.map(x => `item-${x}`);
      });

      expect(results).toHaveLength(50);
      expect(results[0]).toBe('item-0');
      expect(results[49]).toBe('item-49');
    });

    it('should aggregate results when batch returns different count', async () => {
      const processor = new BatchProcessor({ batchSize: 10 });
      const items = Array.from({ length: 30 }, (_, i) => i);

      // Each batch returns only even numbers
      const results = await processor.processBatches(items, async (batch) => {
        return batch.filter(x => x % 2 === 0);
      });

      expect(results).toHaveLength(15); // Half of 30
      expect(results.every(x => x % 2 === 0)).toBe(true);
    });
  });

  describe('Batch Strategies', () => {
    it('should use FixedBatchStrategy by default', async () => {
      const processor = new BatchProcessor({ 
        batchSize: 20, 
        interBatchDelayMs: 50 
      });
      const items = Array.from({ length: 60 }, (_, i) => i);
      const batches: number[][] = [];

      await processor.processBatches(items, async (batch) => {
        batches.push([...batch]);
        return batch;
      });

      // All batches should be same size (except possibly last)
      expect(batches[0]).toHaveLength(20);
      expect(batches[1]).toHaveLength(20);
      expect(batches[2]).toHaveLength(20);
    });

    it('should accept custom batch strategy', async () => {
      // Custom strategy that doubles batch size each time
      class DoublingStrategy implements IBatchStrategy {
        calculateBatchSize(totalItems: number): number {
          return 10; // Start with 10
        }

        calculateDelay(batchNumber: number, totalBatches: number): number {
          return batchNumber < totalBatches - 1 ? 10 : 0;
        }
      }

      const strategy = new DoublingStrategy();
      const processor = new BatchProcessor(undefined, strategy);
      const items = Array.from({ length: 50 }, (_, i) => i);
      const batches: number[][] = [];

      await processor.processBatches(items, async (batch) => {
        batches.push([...batch]);
        return batch;
      });

      expect(batches.length).toBeGreaterThan(0);
    });
  });

  describe('FixedBatchStrategy', () => {
    it('should return constant batch size', () => {
      const strategy = new FixedBatchStrategy(25, 100);
      
      expect(strategy.calculateBatchSize(10)).toBe(25);
      expect(strategy.calculateBatchSize(100)).toBe(25);
      expect(strategy.calculateBatchSize(1000)).toBe(25);
    });

    it('should return constant delay except for last batch', () => {
      const strategy = new FixedBatchStrategy(25, 100);
      
      expect(strategy.calculateDelay(0, 5)).toBe(100);
      expect(strategy.calculateDelay(1, 5)).toBe(100);
      expect(strategy.calculateDelay(3, 5)).toBe(100);
      expect(strategy.calculateDelay(4, 5)).toBe(0); // Last batch
    });

    it('should return zero delay for single batch', () => {
      const strategy = new FixedBatchStrategy(25, 100);
      expect(strategy.calculateDelay(0, 1)).toBe(0);
    });
  });

  describe('Error Handling', () => {
    it('should continue processing despite batch errors', async () => {
      const processor = new BatchProcessor({ batchSize: 10, interBatchDelayMs: 0 });
      const items = Array.from({ length: 30 }, (_, i) => i);

      // Should not throw, but continue processing
      const results = await processor.processBatches(items, async (batch) => {
        if (batch[0] === 10) {
          throw new Error('Batch processing failed');
        }
        return batch;
      });

      // Should have processed all batches (3 total)
      // First batch: 10 items, Second batch: error placeholders, Third batch: 10 items
      expect(results).toHaveLength(30);
    });

    it('should continue processing all batches even when one fails', async () => {
      const processor = new BatchProcessor({ batchSize: 10, interBatchDelayMs: 0 });
      const items = Array.from({ length: 50 }, (_, i) => i);
      const processedBatches: number[] = [];

      const results = await processor.processBatches(items, async (batch) => {
        processedBatches.push(batch[0]);
        if (batch[0] === 20) {
          throw new Error('Error in third batch');
        }
        return batch;
      });

      // Should have attempted all 5 batches (0, 10, 20, 30, 40)
      expect(processedBatches).toEqual([0, 10, 20, 30, 40]);
      
      // Results should include all items
      expect(results).toHaveLength(50);
    });

    it('should handle errors in processFn gracefully and continue processing', async () => {
      const processor = new BatchProcessor({ batchSize: 10, interBatchDelayMs: 0 });
      const items = Array.from({ length: 20 }, (_, i) => i);

      let batchCount = 0;
      const results = await processor.processBatches(items, async (batch) => {
        batchCount++;
        // All batches fail
        throw new Error('Custom error');
      });

      // Should have attempted all batches despite errors
      expect(batchCount).toBe(2); // 20 items / 10 per batch = 2 batches
      
      // Results should contain error placeholders for all items
      expect(results).toHaveLength(20);
      expect(results.every((r: any) => r.error)).toBe(true);
    });
  });

  describe('Sequential Processing', () => {
    it('should process batches sequentially, not in parallel', async () => {
      const processor = new BatchProcessor({ 
        batchSize: 10, 
        interBatchDelayMs: 0 
      });
      const items = Array.from({ length: 30 }, (_, i) => i);
      const processingOrder: number[] = [];
      let activeCount = 0;
      let maxActive = 0;

      await processor.processBatches(items, async (batch) => {
        activeCount++;
        maxActive = Math.max(maxActive, activeCount);
        processingOrder.push(batch[0]);
        await new Promise(resolve => setTimeout(resolve, 20));
        activeCount--;
        return batch;
      });

      // Should never have more than 1 batch processing at a time
      expect(maxActive).toBe(1);
      
      // Should process in order
      expect(processingOrder).toEqual([0, 10, 20]);
    });

    it('should wait for batch to complete before starting next', async () => {
      const processor = new BatchProcessor({ 
        batchSize: 5, 
        interBatchDelayMs: 10 
      });
      const items = Array.from({ length: 15 }, (_, i) => i);
      const completionOrder: string[] = [];

      await processor.processBatches(items, async (batch) => {
        completionOrder.push(`start-${batch[0]}`);
        await new Promise(resolve => setTimeout(resolve, 30));
        completionOrder.push(`end-${batch[0]}`);
        return batch;
      });

      // Each batch should fully complete before next starts
      expect(completionOrder).toEqual([
        'start-0', 'end-0',
        'start-5', 'end-5',
        'start-10', 'end-10',
      ]);
    });
  });

  describe('Performance', () => {
    it('should handle large batches efficiently', async () => {
      const processor = new BatchProcessor({ 
        batchSize: 100, 
        interBatchDelayMs: 0 
      });
      const items = Array.from({ length: 1000 }, (_, i) => i);

      const startTime = Date.now();
      const results = await processor.processBatches(items, async (batch) => {
        return batch.map(x => x * 2);
      });
      const duration = Date.now() - startTime;

      expect(results).toHaveLength(1000);
      expect(duration).toBeLessThan(100); // Should be fast with no delays
    });

    it('should handle many small batches', async () => {
      const processor = new BatchProcessor({ 
        batchSize: 5, 
        interBatchDelayMs: 1 
      });
      const items = Array.from({ length: 100 }, (_, i) => i);

      const results = await processor.processBatches(items, async (batch) => {
        return batch;
      });

      expect(results).toHaveLength(100);
      expect(results[0]).toBe(0);
      expect(results[99]).toBe(99);
    });
  });
});
