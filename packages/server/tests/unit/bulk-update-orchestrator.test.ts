/**
 * Unit tests for Bulk Update Orchestrator
 * 
 * Tests the orchestration of all performance components including
 * input validation, option handling, error aggregation, and metrics.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  BulkUpdateOrchestrator,
  type BulkUpdateInput,
  type BulkUpdateOptions,
  type UpdateFunction,
} from '../../src/performance/bulk-update-orchestrator.js';
import {
  IConcurrencyLimiter,
  type ConcurrencyConfig,
} from '../../src/performance/concurrency-limiter.js';
import {
  IBatchProcessor,
  type BatchConfig,
} from '../../src/performance/batch-processor.js';
import {
  IResponseOptimizer,
  type RawUpdateResult,
  type BulkUpdateResult,
  type ResponseFormat,
} from '../../src/performance/response-optimizer.js';

/**
 * Mock Concurrency Limiter for testing
 */
class MockConcurrencyLimiter implements IConcurrencyLimiter {
  private executedCount = 0;
  private maxConcurrent: number;

  constructor(maxConcurrent: number = 10) {
    this.maxConcurrent = maxConcurrent;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.executedCount++;
    return await fn();
  }

  getQueueDepth(): number {
    return 0;
  }

  getActiveCount(): number {
    return 0;
  }

  getConfig(): ConcurrencyConfig {
    return { maxConcurrent: this.maxConcurrent };
  }

  getExecutedCount(): number {
    return this.executedCount;
  }
}

/**
 * Mock Batch Processor for testing
 */
class MockBatchProcessor implements IBatchProcessor {
  private batchSize: number;
  private interBatchDelayMs: number;
  private processedBatches: number = 0;

  constructor(batchSize: number = 50, interBatchDelayMs: number = 200) {
    this.batchSize = batchSize;
    this.interBatchDelayMs = interBatchDelayMs;
  }

  async processBatches<T, R>(
    updates: T[],
    processFn: (batch: T[]) => Promise<R[]>
  ): Promise<R[]> {
    const results: R[] = [];
    for (let i = 0; i < updates.length; i += this.batchSize) {
      const batch = updates.slice(i, i + this.batchSize);
      this.processedBatches++;
      const batchResults = await processFn(batch);
      results.push(...batchResults);
    }
    return results;
  }

  getConfig(): BatchConfig {
    return {
      batchSize: this.batchSize,
      interBatchDelayMs: this.interBatchDelayMs,
    };
  }

  getProcessedBatches(): number {
    return this.processedBatches;
  }
}

/**
 * Mock Response Optimizer for testing
 */
class MockResponseOptimizer implements IResponseOptimizer {
  private lastFormat?: ResponseFormat;

  optimize(
    results: RawUpdateResult[],
    format: ResponseFormat
  ): BulkUpdateResult {
    this.lastFormat = format;

    const successful: Array<{ issueId: string; issue?: any }> = [];
    const failed: Array<{ issueId: string; error: string }> = [];

    for (const result of results) {
      if (result.error) {
        failed.push({ issueId: result.issueId, error: result.error });
      } else {
        if (format === 'compact') {
          successful.push({ issueId: result.issueId });
        } else {
          successful.push({ issueId: result.issueId, issue: result.issue });
        }
      }
    }

    return {
      successful,
      failed,
      summary: {
        total: results.length,
        succeeded: successful.length,
        failed: failed.length,
      },
    };
  }

  getLastFormat(): ResponseFormat | undefined {
    return this.lastFormat;
  }
}

describe('BulkUpdateOrchestrator', () => {
  let mockConcurrencyLimiter: MockConcurrencyLimiter;
  let mockBatchProcessor: MockBatchProcessor;
  let mockResponseOptimizer: MockResponseOptimizer;
  let orchestrator: BulkUpdateOrchestrator;

  beforeEach(() => {
    mockConcurrencyLimiter = new MockConcurrencyLimiter(10);
    mockBatchProcessor = new MockBatchProcessor(50, 200);
    mockResponseOptimizer = new MockResponseOptimizer();
    orchestrator = new BulkUpdateOrchestrator(
      mockConcurrencyLimiter,
      mockBatchProcessor,
      mockResponseOptimizer
    );
  });

  describe('Input Validation', () => {
    it('should reject null or undefined input', async () => {
      const updateFn: UpdateFunction = async () => ({});

      await expect(
        orchestrator.execute(null as any, updateFn)
      ).rejects.toThrow('Bulk update input is required');

      await expect(
        orchestrator.execute(undefined as any, updateFn)
      ).rejects.toThrow('Bulk update input is required');
    });

    it('should reject uniform mode with empty issueIds', async () => {
      const input: BulkUpdateInput = {
        issueIds: [],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async () => ({});

      await expect(orchestrator.execute(input, updateFn)).rejects.toThrow(
        'issueIds must be a non-empty array'
      );
    });

    it('should reject uniform mode with missing fields', async () => {
      const input: any = {
        issueIds: ['TH-1', 'TH-2'],
      };
      const updateFn: UpdateFunction = async () => ({});

      await expect(orchestrator.execute(input, updateFn)).rejects.toThrow(
        'fields must be an object'
      );
    });

    it('should reject per-issue mode with empty updates', async () => {
      const input: BulkUpdateInput = {
        updates: [],
      };
      const updateFn: UpdateFunction = async () => ({});

      await expect(orchestrator.execute(input, updateFn)).rejects.toThrow(
        'updates must be a non-empty array'
      );
    });

    it('should reject per-issue mode with invalid update structure', async () => {
      const input: any = {
        updates: [{ issueId: 'TH-1' }], // Missing fields
      };
      const updateFn: UpdateFunction = async () => ({});

      await expect(orchestrator.execute(input, updateFn)).rejects.toThrow(
        'Each update must have a fields object'
      );
    });

    it('should reject invalid input format', async () => {
      const input: any = {
        invalidKey: 'value',
      };
      const updateFn: UpdateFunction = async () => ({});

      await expect(orchestrator.execute(input, updateFn)).rejects.toThrow(
        'Invalid bulk update input'
      );
    });

    it('should accept valid uniform mode input', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async () => ({ id: 'TH-1' });

      const result = await orchestrator.execute(input, updateFn);
      expect(result.summary.total).toBe(2);
    });

    it('should accept valid per-issue mode input', async () => {
      const input: BulkUpdateInput = {
        updates: [
          { issueId: 'TH-1', fields: { Summary: 'Test 1' } },
          { issueId: 'TH-2', fields: { Summary: 'Test 2' } },
        ],
      };
      const updateFn: UpdateFunction = async () => ({ id: 'TH-1' });

      const result = await orchestrator.execute(input, updateFn);
      expect(result.summary.total).toBe(2);
    });
  });

  describe('Option Handling', () => {
    it('should use default options when not provided', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async () => ({ id: 'TH-1' });

      await orchestrator.execute(input, updateFn);

      // Should use detailed format by default
      expect(mockResponseOptimizer.getLastFormat()).toBe('detailed');
    });

    it('should apply responseFormat option', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async () => ({ id: 'TH-1' });
      const options: BulkUpdateOptions = {
        responseFormat: 'compact',
      };

      await orchestrator.execute(input, updateFn, options);

      expect(mockResponseOptimizer.getLastFormat()).toBe('compact');
    });

    it('should apply batchSize option', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 100 }, (_, i) => `TH-${i}`),
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async () => ({ id: 'TH-1' });
      const options: BulkUpdateOptions = {
        batchSize: 25,
      };

      const result = await orchestrator.execute(input, updateFn, options);

      // Should have processed 4 batches (100 / 25)
      expect(result.summary.batchCount).toBe(4);
      expect(result.summary.total).toBe(100);
    });

    it('should apply concurrency option', async () => {
      const customLimiter = new MockConcurrencyLimiter(5);
      const customOrchestrator = new BulkUpdateOrchestrator(
        customLimiter,
        mockBatchProcessor,
        mockResponseOptimizer
      );

      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2', 'TH-3'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async () => ({ id: 'TH-1' });
      const options: BulkUpdateOptions = {
        concurrency: 5,
      };

      await customOrchestrator.execute(input, updateFn, options);

      expect(customLimiter.getConfig().maxConcurrent).toBe(5);
    });

    it('should handle partial options', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async () => ({ id: 'TH-1' });
      const options: BulkUpdateOptions = {
        responseFormat: 'compact',
        // Other options use defaults
      };

      const result = await orchestrator.execute(input, updateFn, options);

      expect(mockResponseOptimizer.getLastFormat()).toBe('compact');
      expect(result.summary.total).toBe(1);
    });
  });

  describe('Component Orchestration', () => {
    it('should coordinate all components for uniform mode', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2', 'TH-3'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      const result = await orchestrator.execute(input, updateFn);

      // All components should have been used
      expect(mockConcurrencyLimiter.getExecutedCount()).toBe(3);
      expect(mockBatchProcessor.getProcessedBatches()).toBeGreaterThan(0);
      expect(mockResponseOptimizer.getLastFormat()).toBeDefined();
      expect(result.summary.total).toBe(3);
    });

    it('should coordinate all components for per-issue mode', async () => {
      const input: BulkUpdateInput = {
        updates: [
          { issueId: 'TH-1', fields: { Summary: 'Test 1' } },
          { issueId: 'TH-2', fields: { Summary: 'Test 2' } },
          { issueId: 'TH-3', fields: { Summary: 'Test 3' } },
        ],
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      const result = await orchestrator.execute(input, updateFn);

      expect(mockConcurrencyLimiter.getExecutedCount()).toBe(3);
      expect(mockBatchProcessor.getProcessedBatches()).toBeGreaterThan(0);
      expect(result.summary.total).toBe(3);
    });

    it('should process large batches correctly', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 150 }, (_, i) => `TH-${i}`),
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(150);
      expect(result.summary.succeeded).toBe(150);
      expect(mockBatchProcessor.getProcessedBatches()).toBe(3); // 150 / 50 = 3
    });
  });

  describe('Error Aggregation', () => {
    it('should collect errors from failed updates', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2', 'TH-3'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => {
        if (issueId === 'TH-2') {
          throw new Error('Update failed for TH-2');
        }
        return { id: issueId };
      };

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(3);
      expect(result.summary.succeeded).toBe(2);
      expect(result.summary.failed).toBe(1);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].issueId).toBe('TH-2');
      expect(result.failed[0].error).toContain('Update failed for TH-2');
    });

    it('should continue processing after individual failures', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2', 'TH-3', 'TH-4', 'TH-5'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => {
        if (issueId === 'TH-2' || issueId === 'TH-4') {
          throw new Error(`Update failed for ${issueId}`);
        }
        return { id: issueId };
      };

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(5);
      expect(result.summary.succeeded).toBe(3);
      expect(result.summary.failed).toBe(2);
      expect(result.successful.map(s => s.issueId)).toEqual([
        'TH-1',
        'TH-3',
        'TH-5',
      ]);
      expect(result.failed.map(f => f.issueId)).toEqual(['TH-2', 'TH-4']);
    });

    it('should handle all updates failing', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2', 'TH-3'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async () => {
        throw new Error('All updates fail');
      };

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(3);
      expect(result.summary.succeeded).toBe(0);
      expect(result.summary.failed).toBe(3);
      expect(result.failed).toHaveLength(3);
    });

    it('should handle all updates succeeding', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2', 'TH-3'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(3);
      expect(result.summary.succeeded).toBe(3);
      expect(result.summary.failed).toBe(0);
      expect(result.successful).toHaveLength(3);
    });

    it('should preserve error messages', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => {
        if (issueId === 'TH-2') {
          throw new Error('Specific error message for TH-2');
        }
        return { id: issueId };
      };

      const result = await orchestrator.execute(input, updateFn);

      expect(result.failed[0].error).toBe('Specific error message for TH-2');
    });
  });

  describe('Timing and Performance Metrics', () => {
    it('should include duration in summary', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => {
        await new Promise(resolve => setTimeout(resolve, 10));
        return { id: issueId };
      };

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.duration).toBeDefined();
      expect(result.summary.duration).toBeGreaterThan(0);
    });

    it('should include batch count in summary', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 100 }, (_, i) => `TH-${i}`),
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.batchCount).toBeDefined();
      expect(result.summary.batchCount).toBe(2); // 100 / 50 = 2
    });

    it('should track timing even on failure', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async () => {
        await new Promise(resolve => setTimeout(resolve, 10));
        throw new Error('Update failed');
      };

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.duration).toBeDefined();
      expect(result.summary.duration).toBeGreaterThan(0);
    });

    it('should measure total execution time accurately', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2', 'TH-3'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => {
        await new Promise(resolve => setTimeout(resolve, 10));
        return { id: issueId };
      };

      const startTime = Date.now();
      const result = await orchestrator.execute(input, updateFn);
      const actualDuration = Date.now() - startTime;

      expect(result.summary.duration).toBeDefined();
      expect(result.summary.duration).toBeGreaterThan(0);
      expect(result.summary.duration).toBeLessThanOrEqual(actualDuration + 10);
    });
  });

  describe('Dependency Injection', () => {
    it('should use injected concurrency limiter', async () => {
      const customLimiter = new MockConcurrencyLimiter(5);
      const customOrchestrator = new BulkUpdateOrchestrator(
        customLimiter,
        mockBatchProcessor,
        mockResponseOptimizer
      );

      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      await customOrchestrator.execute(input, updateFn);

      expect(customLimiter.getExecutedCount()).toBe(2);
    });

    it('should use injected batch processor', async () => {
      const customProcessor = new MockBatchProcessor(10, 50);
      const customOrchestrator = new BulkUpdateOrchestrator(
        mockConcurrencyLimiter,
        customProcessor,
        mockResponseOptimizer
      );

      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 30 }, (_, i) => `TH-${i}`),
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      await customOrchestrator.execute(input, updateFn);

      expect(customProcessor.getProcessedBatches()).toBe(3); // 30 / 10 = 3
    });

    it('should use injected response optimizer', async () => {
      const customOptimizer = new MockResponseOptimizer();
      const customOrchestrator = new BulkUpdateOrchestrator(
        mockConcurrencyLimiter,
        mockBatchProcessor,
        customOptimizer
      );

      const input: BulkUpdateInput = {
        issueIds: ['TH-1'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });
      const options: BulkUpdateOptions = {
        responseFormat: 'compact',
      };

      await customOrchestrator.execute(input, updateFn, options);

      expect(customOptimizer.getLastFormat()).toBe('compact');
    });

    it('should work with default components when none injected', async () => {
      const defaultOrchestrator = new BulkUpdateOrchestrator();

      const input: BulkUpdateInput = {
        issueIds: ['TH-1', 'TH-2'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      const result = await defaultOrchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(2);
      expect(result.summary.succeeded).toBe(2);
    });
  });

  describe('Edge Cases', () => {
    it('should handle single issue update', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TH-1'],
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(1);
      expect(result.summary.succeeded).toBe(1);
      expect(result.summary.batchCount).toBe(1);
    });

    it('should handle very large batch', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 500 }, (_, i) => `TH-${i}`),
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => ({ id: issueId });

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(500);
      expect(result.summary.succeeded).toBe(500);
      expect(result.summary.batchCount).toBe(10); // 500 / 50 = 10
    });

    it('should handle mixed success and failure in large batch', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 100 }, (_, i) => `TH-${i}`),
        fields: { Summary: 'Test' },
      };
      const updateFn: UpdateFunction = async (issueId) => {
        const num = parseInt(issueId.split('-')[1]);
        if (num % 10 === 0) {
          throw new Error(`Failed: ${issueId}`);
        }
        return { id: issueId };
      };

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(100);
      expect(result.summary.succeeded).toBe(90);
      expect(result.summary.failed).toBe(10);
    });

    it('should handle different field types', async () => {
      const input: BulkUpdateInput = {
        updates: [
          { issueId: 'TH-1', fields: { Summary: 'Test', Priority: 'High' } },
          { issueId: 'TH-2', fields: { Description: 'Desc', State: 'Open' } },
          { issueId: 'TH-3', fields: { Assignee: 'user1' } },
        ],
      };
      const updateFn: UpdateFunction = async (issueId, fields) => ({
        id: issueId,
        fields,
      });

      const result = await orchestrator.execute(input, updateFn);

      expect(result.summary.total).toBe(3);
      expect(result.summary.succeeded).toBe(3);
    });
  });
});
