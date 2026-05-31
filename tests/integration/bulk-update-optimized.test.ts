/**
 * Integration tests for optimized bulk update functionality
 * 
 * Tests the bulkUpdateIssues function with the orchestrator integration,
 * including various batch sizes, response formats, and configuration overrides.
 * 
 * Requirements: 8.1, 8.2, 8.3, 8.4
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { bulkUpdateIssues } from '../../src/youtrack/issues.js';
import { mockYouTrackAPI, setupMockEnvironment, cleanupMockEnvironment, mockIssues } from '../helpers/mock-youtrack.js';
import { BulkUpdateInput } from '../../src/youtrack/types.js';
import { BulkUpdateOptions } from '../../src/performance/bulk-update-orchestrator.js';

// vi.mock must be at module level so Vitest can hoist it. The mockYouTrackAPI()
// helper also calls vi.mock but that call is inside a function and won't be hoisted.
vi.mock('undici', () => ({
  Agent: class MockAgent {
    constructor(_opts?: any) {}
    close() { return Promise.resolve(); }
  },
  request: vi.fn(async (url: string, options: any) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const method = options?.method || 'GET';

    let statusCode = 200;
    let responseBody: any = {};

    if (path.startsWith('/api/admin/projects')) {
      responseBody = [{ id: 'test-project-id', shortName: 'TEST', name: 'Test Project' }];
    } else if (path.startsWith('/api/issues')) {
      if (method === 'POST') {
        // Create / update issue
        const issueIdMatch = path.match(/\/api\/issues\/([^/?]+)/);
        const issueId = issueIdMatch?.[1];
        if (issueId) {
          // Update — return updated issue or 404 for obviously invalid IDs
          const knownPrefixes = ['TEST-'];
          const isKnown = knownPrefixes.some(p => issueId.startsWith(p));
          if (!isKnown) {
            statusCode = 404;
            responseBody = { error: 'Issue not found', error_description: `Issue ${issueId} does not exist` };
          } else {
            responseBody = {
              id: issueId,
              idReadable: issueId,
              summary: 'Updated Issue',
              project: { shortName: 'TEST' },
              customFields: []
            };
          }
        } else {
          // Create new issue
          responseBody = { id: 'new-issue-id', idReadable: 'TEST-999', summary: 'New Issue', project: { shortName: 'TEST' }, customFields: [] };
        }
      } else {
        // GET issues
        const issueIdMatch = path.match(/\/api\/issues\/([^/?]+)/);
        const issueId = issueIdMatch?.[1];
        if (issueId) {
          const knownPrefixes = ['TEST-'];
          const isKnown = knownPrefixes.some(p => issueId.startsWith(p));
          if (!isKnown) {
            statusCode = 404;
            responseBody = { error: 'Issue not found' };
          } else {
            responseBody = { id: issueId, idReadable: issueId, summary: 'Test Issue', project: { shortName: 'TEST' }, customFields: [] };
          }
        } else {
          responseBody = mockIssues;
        }
      }
    } else if (path.startsWith('/api/admin/users/me')) {
      responseBody = { id: 'test-user-id', login: 'testuser', fullName: 'Test User' };
    } else {
      statusCode = 404;
      responseBody = { error: 'Not found' };
    }

    return {
      statusCode,
      body: { text: async () => JSON.stringify(responseBody) }
    };
  })
}));

describe('Optimized Bulk Update Integration Tests', () => {
  beforeAll(() => {
    setupMockEnvironment();
    mockYouTrackAPI();
  });

  afterAll(() => {
    cleanupMockEnvironment();
  });

  describe('Uniform Mode with Various Batch Sizes', () => {
    it('should handle bulk update with 10 issues', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 10 }, (_, i) => `TEST-${i + 1}`),
        fields: { State: 'In Progress' }
      };

      const result = await bulkUpdateIssues(input);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(10);
      expect(result.summary.succeeded).toBeGreaterThanOrEqual(0);
      expect(result.summary.failed).toBeGreaterThanOrEqual(0);
      expect(result.summary.succeeded + result.summary.failed).toBe(10);
      expect(result.summary.duration).toBeDefined();
      expect(result.summary.batchCount).toBeDefined();
    });

    it('should handle bulk update with 50 issues', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 50 }, (_, i) => `TEST-${i + 1}`),
        fields: { Priority: 'High' }
      };

      const result = await bulkUpdateIssues(input);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(50);
      expect(result.summary.succeeded + result.summary.failed).toBe(50);
      expect(result.summary.duration).toBeDefined();
      expect(result.summary.batchCount).toBeGreaterThanOrEqual(1);
    });

    it('should handle bulk update with 100 issues', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 100 }, (_, i) => `TEST-${i + 1}`),
        fields: { Assignee: 'john.doe' }
      };

      const result = await bulkUpdateIssues(input);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(100);
      expect(result.summary.succeeded + result.summary.failed).toBe(100);
      expect(result.summary.duration).toBeDefined();
      expect(result.summary.batchCount).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Per-Issue Mode with Different Field Updates', () => {
    it('should handle per-issue updates with different fields', async () => {
      const input: BulkUpdateInput = {
        updates: [
          { issueId: 'TEST-1', fields: { State: 'In Progress' } },
          { issueId: 'TEST-2', fields: { Priority: 'High' } },
          { issueId: 'TEST-3', fields: { Assignee: 'john.doe' } },
          { issueId: 'TEST-4', fields: { summary: 'Updated summary' } },
          { issueId: 'TEST-5', fields: { State: 'Done', Priority: 'Low' } }
        ]
      };

      const result = await bulkUpdateIssues(input);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(5);
      expect(result.summary.succeeded + result.summary.failed).toBe(5);
      expect(result.summary.duration).toBeDefined();
    });

    it('should handle per-issue updates with mixed standard and custom fields', async () => {
      const input: BulkUpdateInput = {
        updates: [
          { issueId: 'TEST-1', fields: { summary: 'New summary', State: 'Open' } },
          { issueId: 'TEST-2', fields: { description: 'New description', Priority: 'Critical' } },
          { issueId: 'TEST-3', fields: { summary: 'Another summary', Assignee: 'jane.doe', State: 'In Progress' } }
        ]
      };

      const result = await bulkUpdateIssues(input);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(3);
      expect(result.summary.succeeded + result.summary.failed).toBe(3);
    });
  });

  describe('Compact vs Detailed Response Formats', () => {
    it('should return detailed response format by default', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TEST-1', 'TEST-2', 'TEST-3'],
        fields: { State: 'In Progress' }
      };

      const result = await bulkUpdateIssues(input);

      expect(result).toBeDefined();
      expect(result.successful).toBeDefined();
      expect(result.failed).toBeDefined();
      
      // In detailed mode, successful updates should include issue objects
      if (result.successful.length > 0) {
        expect(result.successful[0].issue).toBeDefined();
        expect(result.successful[0].issueId).toBeDefined();
      }
    });

    it('should return compact response format when requested', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TEST-1', 'TEST-2', 'TEST-3'],
        fields: { State: 'In Progress' }
      };

      const options: BulkUpdateOptions = {
        responseFormat: 'compact'
      };

      const result = await bulkUpdateIssues(input, options);

      expect(result).toBeDefined();
      expect(result.successful).toBeDefined();
      expect(result.failed).toBeDefined();
      
      // In compact mode, successful updates should NOT include issue objects
      if (result.successful.length > 0) {
        expect(result.successful[0].issue).toBeUndefined();
        expect(result.successful[0].issueId).toBeDefined();
      }
    });

    it('should return detailed response format when explicitly requested', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TEST-1', 'TEST-2'],
        fields: { Priority: 'High' }
      };

      const options: BulkUpdateOptions = {
        responseFormat: 'detailed'
      };

      const result = await bulkUpdateIssues(input, options);

      expect(result).toBeDefined();
      if (result.successful.length > 0) {
        expect(result.successful[0].issue).toBeDefined();
      }
    });
  });

  describe('Configuration Overrides via Options', () => {
    it('should accept custom batch size override', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 30 }, (_, i) => `TEST-${i + 1}`),
        fields: { State: 'Open' }
      };

      const options: BulkUpdateOptions = {
        batchSize: 10
      };

      const result = await bulkUpdateIssues(input, options);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(30);
      // With batch size of 10, we should have 3 batches
      expect(result.summary.batchCount).toBe(3);
    });

    it('should accept custom concurrency override', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 20 }, (_, i) => `TEST-${i + 1}`),
        fields: { Priority: 'Normal' }
      };

      const options: BulkUpdateOptions = {
        concurrency: 5
      };

      const result = await bulkUpdateIssues(input, options);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(20);
      expect(result.summary.succeeded + result.summary.failed).toBe(20);
    });

    it('should accept multiple configuration overrides', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 25 }, (_, i) => `TEST-${i + 1}`),
        fields: { State: 'In Progress' }
      };

      const options: BulkUpdateOptions = {
        responseFormat: 'compact',
        batchSize: 10,
        concurrency: 3
      };

      const result = await bulkUpdateIssues(input, options);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(25);
      expect(result.summary.batchCount).toBeGreaterThanOrEqual(2);
      
      // Verify compact format
      if (result.successful.length > 0) {
        expect(result.successful[0].issue).toBeUndefined();
      }
    });
  });

  describe('Backward Compatibility', () => {
    it('should work without options parameter (backward compatible)', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TEST-1', 'TEST-2', 'TEST-3'],
        fields: { State: 'Open' }
      };

      // Call without options parameter
      const result = await bulkUpdateIssues(input);

      expect(result).toBeDefined();
      expect(result.successful).toBeDefined();
      expect(result.failed).toBeDefined();
      expect(result.summary).toBeDefined();
      expect(result.summary.total).toBe(3);
      expect(result.summary.succeeded).toBeDefined();
      expect(result.summary.failed).toBeDefined();
    });

    it('should maintain existing response structure', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TEST-1', 'TEST-2'],
        fields: { Priority: 'High' }
      };

      const result = await bulkUpdateIssues(input);

      // Verify response structure matches existing format
      expect(result).toHaveProperty('successful');
      expect(result).toHaveProperty('failed');
      expect(result).toHaveProperty('summary');
      expect(result.summary).toHaveProperty('total');
      expect(result.summary).toHaveProperty('succeeded');
      expect(result.summary).toHaveProperty('failed');
      
      // New fields should be present
      expect(result.summary).toHaveProperty('duration');
      expect(result.summary).toHaveProperty('batchCount');
    });

    it('should handle both uniform and per-issue input formats', async () => {
      // Test uniform format
      const uniformInput: BulkUpdateInput = {
        issueIds: ['TEST-1', 'TEST-2'],
        fields: { State: 'Open' }
      };

      const uniformResult = await bulkUpdateIssues(uniformInput);
      expect(uniformResult.summary.total).toBe(2);

      // Test per-issue format
      const perIssueInput: BulkUpdateInput = {
        updates: [
          { issueId: 'TEST-3', fields: { State: 'In Progress' } },
          { issueId: 'TEST-4', fields: { Priority: 'Low' } }
        ]
      };

      const perIssueResult = await bulkUpdateIssues(perIssueInput);
      expect(perIssueResult.summary.total).toBe(2);
    });
  });

  describe('Error Handling', () => {
    it('should handle partial failures gracefully', async () => {
      const input: BulkUpdateInput = {
        issueIds: ['TEST-1', 'INVALID-999', 'TEST-2', 'NONEXISTENT-123'],
        fields: { State: 'In Progress' }
      };

      const result = await bulkUpdateIssues(input);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(4);
      expect(result.successful.length + result.failed.length).toBe(4);
      
      // Should have some failures for invalid issue IDs
      expect(result.failed.length).toBeGreaterThan(0);
      
      // Failed items should have error messages
      result.failed.forEach(failure => {
        expect(failure.issueId).toBeDefined();
        expect(failure.error).toBeDefined();
        expect(typeof failure.error).toBe('string');
      });
    });

    it('should continue processing after individual failures', async () => {
      const input: BulkUpdateInput = {
        updates: [
          { issueId: 'TEST-1', fields: { State: 'Open' } },
          { issueId: 'INVALID-1', fields: { State: 'Invalid' } },
          { issueId: 'TEST-2', fields: { Priority: 'High' } },
          { issueId: 'INVALID-2', fields: { NonExistentField: 'value' } },
          { issueId: 'TEST-3', fields: { State: 'Done' } }
        ]
      };

      const result = await bulkUpdateIssues(input);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(5);
      // Should have processed all items despite some failures
      expect(result.successful.length + result.failed.length).toBe(5);
    });
  });

  describe('Performance Metrics', () => {
    it('should include duration in summary', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 20 }, (_, i) => `TEST-${i + 1}`),
        fields: { State: 'In Progress' }
      };

      const result = await bulkUpdateIssues(input);

      expect(result.summary.duration).toBeDefined();
      expect(typeof result.summary.duration).toBe('number');
      // Duration can be 0ms when operations complete under 1ms in a warm JIT
      expect(result.summary.duration).toBeGreaterThanOrEqual(0);
    });

    it('should include batch count in summary', async () => {
      const input: BulkUpdateInput = {
        issueIds: Array.from({ length: 75 }, (_, i) => `TEST-${i + 1}`),
        fields: { Priority: 'Normal' }
      };

      const result = await bulkUpdateIssues(input);

      expect(result.summary.batchCount).toBeDefined();
      expect(typeof result.summary.batchCount).toBe('number');
      expect(result.summary.batchCount).toBeGreaterThan(0);
    });
  });
});
