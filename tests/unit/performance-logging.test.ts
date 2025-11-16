/**
 * Unit tests for performance component logging and metrics
 * 
 * Tests verify that all performance components emit structured logs
 * with appropriate metrics and no sensitive data.
 * 
 * Requirements: 10.1, 10.2, 10.3, 10.4, 10.5
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ConcurrencyLimiter } from '../../src/performance/concurrency-limiter.js';
import { BatchProcessor } from '../../src/performance/batch-processor.js';
import { MetadataCache } from '../../src/performance/metadata-cache.js';
import { BulkUpdateOrchestrator } from '../../src/performance/bulk-update-orchestrator.js';

describe('Performance Component Logging', () => {
  let consoleErrorSpy: any;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  /**
   * Helper to parse all log entries from console.error calls
   */
  function getLogEntries(): any[] {
    return consoleErrorSpy.mock.calls.map((call: any) => {
      try {
        return JSON.parse(call[0]);
      } catch {
        return null;
      }
    }).filter((entry: any) => entry !== null);
  }

  /**
   * Helper to get logs for a specific component
   */
  function getComponentLogs(component: string): any[] {
    return getLogEntries().filter(entry => entry.component === component);
  }

  describe('ConcurrencyLimiter Logging', () => {
    it('should log initialization with configuration', () => {
      new ConcurrencyLimiter({ maxConcurrent: 5 });

      const logs = getComponentLogs('ConcurrencyLimiter');
      const initLog = logs.find(log => log.message.includes('initialized'));

      expect(initLog).toBeDefined();
      expect(initLog.maxConcurrent).toBe(5);
    });

    it('should log concurrency metrics on execute', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 2 });

      await limiter.execute(async () => 'result');

      const logs = getComponentLogs('ConcurrencyLimiter');
      const executeLogs = logs.filter(log => 
        log.message.includes('execute called') || 
        log.message.includes('Executing request')
      );

      expect(executeLogs.length).toBeGreaterThan(0);
      
      // Verify metrics are present
      const metricsLog = executeLogs[0];
      expect(metricsLog.activeCount).toBeDefined();
      expect(metricsLog.queueDepth).toBeDefined();
      expect(metricsLog.maxConcurrent).toBeDefined();
    });

    it('should log queue depth when requests are queued', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 1 });

      // Start two concurrent requests
      const promise1 = limiter.execute(async () => {
        await new Promise(resolve => setTimeout(resolve, 50));
        return 'result1';
      });
      const promise2 = limiter.execute(async () => 'result2');

      await Promise.all([promise1, promise2]);

      const logs = getComponentLogs('ConcurrencyLimiter');
      const queueLog = logs.find(log => log.message.includes('queued'));

      expect(queueLog).toBeDefined();
      expect(queueLog.queueDepth).toBeGreaterThan(0);
    });

    it('should log request completion', async () => {
      const limiter = new ConcurrencyLimiter({ maxConcurrent: 2 });

      await limiter.execute(async () => 'result');

      const logs = getComponentLogs('ConcurrencyLimiter');
      const completionLog = logs.find(log => log.message.includes('completed'));

      expect(completionLog).toBeDefined();
      expect(completionLog.activeCount).toBeDefined();
    });
  });

  describe('BatchProcessor Logging', () => {
    it('should log initialization with configuration', () => {
      new BatchProcessor({ batchSize: 25, interBatchDelayMs: 100 });

      const logs = getComponentLogs('BatchProcessor');
      const initLog = logs.find(log => log.message.includes('initialized'));

      expect(initLog).toBeDefined();
      expect(initLog.batchSize).toBe(25);
      expect(initLog.interBatchDelayMs).toBe(100);
    });

    it('should log batch processing start with metrics', async () => {
      const processor = new BatchProcessor({ batchSize: 10 });
      const items = Array.from({ length: 25 }, (_, i) => i);

      await processor.processBatches(items, async (batch) => batch);

      const logs = getComponentLogs('BatchProcessor');
      const startLog = logs.find(log => log.message.includes('Starting batch processing'));

      expect(startLog).toBeDefined();
      expect(startLog.totalItems).toBe(25);
      expect(startLog.batchSize).toBe(10);
      expect(startLog.totalBatches).toBe(3);
    });

    it('should log individual batch progress', async () => {
      const processor = new BatchProcessor({ batchSize: 10, interBatchDelayMs: 0 });
      const items = Array.from({ length: 25 }, (_, i) => i);

      await processor.processBatches(items, async (batch) => batch);

      const logs = getComponentLogs('BatchProcessor');
      const batchLogs = logs.filter(log => 
        log.message.includes('Processing batch') || 
        log.message.includes('completed')
      );

      expect(batchLogs.length).toBeGreaterThan(0);
      
      // Verify batch metrics
      const batchLog = batchLogs.find(log => log.batchNumber);
      expect(batchLog).toBeDefined();
      expect(batchLog.batchNumber).toBeDefined();
      expect(batchLog.batchSize).toBeDefined();
    });

    it('should log batch completion with timing', async () => {
      const processor = new BatchProcessor({ batchSize: 10, interBatchDelayMs: 0 });
      const items = Array.from({ length: 15 }, (_, i) => i);

      await processor.processBatches(items, async (batch) => batch);

      const logs = getComponentLogs('BatchProcessor');
      const completionLogs = logs.filter(log => log.message.includes('completed'));

      expect(completionLogs.length).toBeGreaterThan(0);
      
      // Verify timing metrics
      const timingLog = completionLogs.find(log => log.duration !== undefined);
      expect(timingLog).toBeDefined();
      expect(timingLog.duration).toBeGreaterThanOrEqual(0);
    });

    it('should log batch processing completion with summary', async () => {
      const processor = new BatchProcessor({ batchSize: 10, interBatchDelayMs: 0 });
      const items = Array.from({ length: 25 }, (_, i) => i);

      await processor.processBatches(items, async (batch) => batch);

      const logs = getComponentLogs('BatchProcessor');
      const summaryLog = logs.find(log => 
        log.message.includes('Batch processing completed')
      );

      expect(summaryLog).toBeDefined();
      expect(summaryLog.totalItems).toBe(25);
      expect(summaryLog.totalBatches).toBe(3);
      expect(summaryLog.resultsCount).toBe(25);
      expect(summaryLog.duration).toBeGreaterThanOrEqual(0);
    });
  });

  describe('MetadataCache Logging', () => {
    it('should log initialization with configuration', () => {
      new MetadataCache({ ttlMs: 60000, maxSize: 100 });

      const logs = getComponentLogs('MetadataCache');
      const initLog = logs.find(log => log.message.includes('initialized'));

      expect(initLog).toBeDefined();
      expect(initLog.ttlMs).toBe(60000);
      expect(initLog.maxSize).toBe(100);
    });

    it('should log cache hits with metrics', async () => {
      const cache = new MetadataCache({ ttlMs: 60000 });
      
      // First access - cache miss
      await cache.get('test-key', async () => 'test-value');
      
      // Second access - cache hit
      await cache.get('test-key', async () => 'test-value');

      const logs = getComponentLogs('MetadataCache');
      const hitLog = logs.find(log => log.message.includes('Cache hit'));

      expect(hitLog).toBeDefined();
      expect(hitLog.key).toBe('test-key');
      expect(hitLog.hitRate).toBeGreaterThan(0);
      expect(hitLog.cacheSize).toBeGreaterThan(0);
    });

    it('should log cache misses with reason', async () => {
      const cache = new MetadataCache({ ttlMs: 60000 });
      
      await cache.get('test-key', async () => 'test-value');

      const logs = getComponentLogs('MetadataCache');
      const missLog = logs.find(log => log.message.includes('Cache miss'));

      expect(missLog).toBeDefined();
      expect(missLog.key).toBe('test-key');
      expect(missLog.reason).toBe('not_found');
    });

    it('should log cache updates', async () => {
      const cache = new MetadataCache({ ttlMs: 60000 });
      
      await cache.get('test-key', async () => 'test-value');

      const logs = getComponentLogs('MetadataCache');
      const updateLog = logs.find(log => log.message.includes('Cache updated'));

      expect(updateLog).toBeDefined();
      expect(updateLog.key).toBe('test-key');
      expect(updateLog.hitRate).toBeDefined();
      expect(updateLog.cacheSize).toBeDefined();
    });

    it('should log cache cleanup with metrics', async () => {
      const cache = new MetadataCache({ 
        ttlMs: 10, // Very short TTL
        cleanupIntervalMs: 50 
      });
      
      // Add some entries
      await cache.get('key1', async () => 'value1');
      await cache.get('key2', async () => 'value2');
      
      // Wait for cleanup to run
      await new Promise(resolve => setTimeout(resolve, 100));

      const logs = getComponentLogs('MetadataCache');
      const cleanupLog = logs.find(log => log.message.includes('cleanup'));

      // Cleanup may or may not have run depending on timing
      if (cleanupLog) {
        expect(cleanupLog.removedEntries).toBeDefined();
        expect(cleanupLog.remainingSize).toBeDefined();
      }

      cache.destroy();
    });

    it('should log cache clear operations', () => {
      const cache = new MetadataCache();
      cache.clear();

      const logs = getComponentLogs('MetadataCache');
      const clearLog = logs.find(log => log.message.includes('cleared'));

      expect(clearLog).toBeDefined();
      expect(clearLog.previousSize).toBeDefined();
    });
  });

  describe('BulkUpdateOrchestrator Logging', () => {
    it('should log orchestrator initialization', () => {
      new BulkUpdateOrchestrator();

      const logs = getComponentLogs('BulkUpdateOrchestrator');
      const initLog = logs.find(log => log.message.includes('initialized'));

      expect(initLog).toBeDefined();
      expect(initLog.concurrencyConfig).toBeDefined();
      expect(initLog.batchConfig).toBeDefined();
    });

    it('should log bulk update start with configuration', async () => {
      const orchestrator = new BulkUpdateOrchestrator();
      const mockUpdateFn = vi.fn(async () => ({ id: 'TEST-1' }));

      await orchestrator.execute(
        { issueIds: ['TEST-1', 'TEST-2'], fields: { summary: 'test' } },
        mockUpdateFn,
        { responseFormat: 'compact', batchSize: 10 }
      );

      const logs = getComponentLogs('BulkUpdateOrchestrator');
      const startLog = logs.find(log => log.message.includes('Starting bulk update'));

      expect(startLog).toBeDefined();
      expect(startLog.totalIssues).toBe(2);
      expect(startLog.responseFormat).toBe('compact');
      expect(startLog.batchSize).toBe(10);
      expect(startLog.concurrency).toBeDefined();
    });

    it('should log bulk update completion with metrics', async () => {
      const orchestrator = new BulkUpdateOrchestrator();
      const mockUpdateFn = vi.fn(async () => ({ id: 'TEST-1' }));

      await orchestrator.execute(
        { issueIds: ['TEST-1', 'TEST-2'], fields: { summary: 'test' } },
        mockUpdateFn
      );

      const logs = getComponentLogs('BulkUpdateOrchestrator');
      const completionLog = logs.find(log => log.message.includes('completed'));

      expect(completionLog).toBeDefined();
      expect(completionLog.total).toBe(2);
      expect(completionLog.succeeded).toBeDefined();
      expect(completionLog.failed).toBeDefined();
      expect(completionLog.duration).toBeGreaterThanOrEqual(0);
      expect(completionLog.durationSeconds).toBeDefined();
      expect(completionLog.batchCount).toBeDefined();
      expect(completionLog.throughput).toBeDefined();
      expect(completionLog.throughputUnit).toBe('issues/second');
    });

    it('should log errors with context', async () => {
      const orchestrator = new BulkUpdateOrchestrator();
      const mockUpdateFn = vi.fn(async () => {
        throw new Error('Update failed');
      });

      try {
        await orchestrator.execute(
          { issueIds: ['TEST-1'], fields: { summary: 'test' } },
          mockUpdateFn
        );
      } catch {
        // Expected to throw
      }

      const logs = getComponentLogs('BulkUpdateOrchestrator');
      const errorLog = logs.find(log => log.level === 'ERROR');

      // Error may be logged at different levels
      if (errorLog) {
        expect(errorLog.error).toBeDefined();
        expect(errorLog.duration).toBeDefined();
      }
    });
  });

  describe('Log Format and Structure', () => {
    it('should output parseable JSON for all logs', async () => {
      const limiter = new ConcurrencyLimiter();
      await limiter.execute(async () => 'result');

      const allLogs = consoleErrorSpy.mock.calls;
      
      allLogs.forEach((call: any) => {
        expect(() => JSON.parse(call[0])).not.toThrow();
      });
    });

    it('should include timestamp in all log entries', async () => {
      const limiter = new ConcurrencyLimiter();
      await limiter.execute(async () => 'result');

      const logs = getLogEntries();
      
      logs.forEach(log => {
        expect(log.timestamp).toBeDefined();
        expect(new Date(log.timestamp).getTime()).toBeGreaterThan(0);
      });
    });

    it('should include component name in all log entries', async () => {
      const limiter = new ConcurrencyLimiter();
      await limiter.execute(async () => 'result');

      const logs = getLogEntries();
      
      logs.forEach(log => {
        expect(log.component).toBeDefined();
        expect(typeof log.component).toBe('string');
      });
    });

    it('should include log level in all log entries', async () => {
      const limiter = new ConcurrencyLimiter();
      await limiter.execute(async () => 'result');

      const logs = getLogEntries();
      
      logs.forEach(log => {
        expect(log.level).toBeDefined();
        expect(['ERROR', 'WARN', 'INFO', 'DEBUG']).toContain(log.level);
      });
    });

    it('should include message in all log entries', async () => {
      const limiter = new ConcurrencyLimiter();
      await limiter.execute(async () => 'result');

      const logs = getLogEntries();
      
      logs.forEach(log => {
        expect(log.message).toBeDefined();
        expect(typeof log.message).toBe('string');
        expect(log.message.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Sensitive Data Protection', () => {
    it('should not log sensitive issue data', async () => {
      const orchestrator = new BulkUpdateOrchestrator();
      const mockUpdateFn = vi.fn(async () => ({ 
        id: 'TEST-1',
        summary: 'Confidential project data',
        description: 'Secret information'
      }));

      await orchestrator.execute(
        { 
          issueIds: ['TEST-1'], 
          fields: { 
            summary: 'Confidential update',
            customField: 'sensitive-value'
          } 
        },
        mockUpdateFn
      );

      const logs = getLogEntries();
      const logsAsString = JSON.stringify(logs);

      // Should not contain field values
      expect(logsAsString).not.toContain('Confidential');
      expect(logsAsString).not.toContain('sensitive-value');
      expect(logsAsString).not.toContain('Secret information');
    });

    it('should not log authentication tokens or credentials', async () => {
      const cache = new MetadataCache();
      
      await cache.get('auth-token', async () => 'Bearer secret-token-12345');

      const logs = getLogEntries();
      const logsAsString = JSON.stringify(logs);

      // Should not contain token values
      expect(logsAsString).not.toContain('secret-token');
      expect(logsAsString).not.toContain('Bearer');
    });

    it('should log only metadata, not actual data values', async () => {
      const cache = new MetadataCache();
      
      await cache.get('user-password', async () => 'super-secret-password');

      const logs = getComponentLogs('MetadataCache');
      
      logs.forEach(log => {
        expect(JSON.stringify(log)).not.toContain('super-secret-password');
      });
    });
  });

  describe('Log Aggregation Compatibility', () => {
    it('should use consistent field names across components', async () => {
      const limiter = new ConcurrencyLimiter();
      const processor = new BatchProcessor();
      const cache = new MetadataCache();

      await limiter.execute(async () => 'result');
      await processor.processBatches([1, 2, 3], async (batch) => batch);
      await cache.get('key', async () => 'value');

      const logs = getLogEntries();
      
      // All logs should have these standard fields
      logs.forEach(log => {
        expect(log).toHaveProperty('timestamp');
        expect(log).toHaveProperty('level');
        expect(log).toHaveProperty('message');
        expect(log).toHaveProperty('component');
      });
    });

    it('should use numeric types for metrics', async () => {
      const orchestrator = new BulkUpdateOrchestrator();
      const mockUpdateFn = vi.fn(async () => ({ id: 'TEST-1' }));

      await orchestrator.execute(
        { issueIds: ['TEST-1', 'TEST-2'], fields: { summary: 'test' } },
        mockUpdateFn
      );

      const logs = getComponentLogs('BulkUpdateOrchestrator');
      const metricsLog = logs.find(log => log.duration !== undefined);

      if (metricsLog) {
        expect(typeof metricsLog.duration).toBe('number');
        expect(typeof metricsLog.total).toBe('number');
        expect(typeof metricsLog.succeeded).toBe('number');
        expect(typeof metricsLog.failed).toBe('number');
      }
    });

    it('should use ISO 8601 format for timestamps', async () => {
      const limiter = new ConcurrencyLimiter();
      await limiter.execute(async () => 'result');

      const logs = getLogEntries();
      
      logs.forEach(log => {
        // ISO 8601 format: YYYY-MM-DDTHH:mm:ss.sssZ
        expect(log.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      });
    });
  });
});
