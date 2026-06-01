/**
 * Unit tests for bulkUpdateIssues tool with new optional parameters
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock the bulkUpdateIssues function
vi.mock('../../src/youtrack/issues.js', () => ({
  bulkUpdateIssues: vi.fn()
}));

// Mock the logger
vi.mock('../../src/logging/logger.js', () => ({
  createLogger: vi.fn(() => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  })),
  LogLevel: {
    DEBUG: 'DEBUG',
    INFO: 'INFO',
    WARN: 'WARN',
    ERROR: 'ERROR'
  }
}));

// Mock the registry
vi.mock('../../src/tools/registry.js', () => ({
  registerTool: vi.fn((name, description, category, schema, handler) => {
    // Store the handler for testing
    (global as any).__bulkUpdateIssuesHandler = handler;
  })
}));

describe('bulkUpdateIssues tool', () => {
  let bulkUpdateIssuesMock: any;
  let handler: any;

  beforeEach(async () => {
    // Clear all mocks
    vi.clearAllMocks();

    // Get mocked functions
    const issuesModule = await import('../../src/youtrack/issues.js');
    bulkUpdateIssuesMock = issuesModule.bulkUpdateIssues as any;

    // Import the tool to register it
    await import('../../src/tools/issues/bulk-update-issues.ts');

    // Get the handler
    handler = (global as any).__bulkUpdateIssuesHandler;

    // Set up default mock behavior
    bulkUpdateIssuesMock.mockResolvedValue({
      successful: [],
      failed: [],
      summary: {
        total: 0,
        succeeded: 0,
        failed: 0,
        duration: 100
      }
    });
  });

  describe('uniform mode with new optional parameters', () => {
    it('should pass responseFormat option to bulkUpdateIssues', async () => {
      const input = {
        mode: 'uniform',
        issueIds: ['TH-1', 'TH-2'],
        fields: [
          { name: 'State', value: 'In Progress' }
        ],
        responseFormat: 'compact'
      };

      await handler(input);

      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        {
          issueIds: ['TH-1', 'TH-2'],
          fields: { State: 'In Progress' }
        },
        { responseFormat: 'compact' }
      );
    });

    it('should pass batchSize option to bulkUpdateIssues', async () => {
      const input = {
        mode: 'uniform',
        issueIds: ['TH-1', 'TH-2'],
        fields: [
          { name: 'State', value: 'In Progress' }
        ],
        batchSize: 25
      };

      await handler(input);

      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        {
          issueIds: ['TH-1', 'TH-2'],
          fields: { State: 'In Progress' }
        },
        { batchSize: 25 }
      );
    });

    it('should pass concurrency option to bulkUpdateIssues', async () => {
      const input = {
        mode: 'uniform',
        issueIds: ['TH-1', 'TH-2'],
        fields: [
          { name: 'State', value: 'In Progress' }
        ],
        concurrency: 5
      };

      await handler(input);

      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        {
          issueIds: ['TH-1', 'TH-2'],
          fields: { State: 'In Progress' }
        },
        { concurrency: 5 }
      );
    });

    it('should pass all optional parameters together', async () => {
      const input = {
        mode: 'uniform',
        issueIds: ['TH-1', 'TH-2', 'TH-3'],
        fields: [
          { name: 'State', value: 'In Progress' },
          { name: 'Priority', value: 'High' }
        ],
        responseFormat: 'compact',
        batchSize: 30,
        concurrency: 8
      };

      await handler(input);

      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        {
          issueIds: ['TH-1', 'TH-2', 'TH-3'],
          fields: { 
            State: 'In Progress',
            Priority: 'High'
          }
        },
        { 
          responseFormat: 'compact',
          batchSize: 30,
          concurrency: 8
        }
      );
    });

    it('should not pass options parameter when no optional parameters provided', async () => {
      const input = {
        mode: 'uniform',
        issueIds: ['TH-1', 'TH-2'],
        fields: [
          { name: 'State', value: 'In Progress' }
        ]
      };

      await handler(input);

      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        {
          issueIds: ['TH-1', 'TH-2'],
          fields: { State: 'In Progress' }
        },
        undefined
      );
    });
  });

  describe('per-issue mode with new optional parameters', () => {
    it('should pass responseFormat option to bulkUpdateIssues', async () => {
      const input = {
        mode: 'per-issue',
        updates: [
          {
            issueId: 'TH-1',
            fields: [{ name: 'State', value: 'In Progress' }]
          },
          {
            issueId: 'TH-2',
            fields: [{ name: 'State', value: 'Done' }]
          }
        ],
        responseFormat: 'detailed'
      };

      await handler(input);

      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        {
          updates: [
            { issueId: 'TH-1', fields: { State: 'In Progress' } },
            { issueId: 'TH-2', fields: { State: 'Done' } }
          ]
        },
        { responseFormat: 'detailed' }
      );
    });

    it('should pass all optional parameters in per-issue mode', async () => {
      const input = {
        mode: 'per-issue',
        updates: [
          {
            issueId: 'TH-1',
            fields: [{ name: 'State', value: 'In Progress' }]
          }
        ],
        responseFormat: 'compact',
        batchSize: 20,
        concurrency: 3
      };

      await handler(input);

      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        {
          updates: [
            { issueId: 'TH-1', fields: { State: 'In Progress' } }
          ]
        },
        { 
          responseFormat: 'compact',
          batchSize: 20,
          concurrency: 3
        }
      );
    });

    it('should not pass options parameter when no optional parameters provided', async () => {
      const input = {
        mode: 'per-issue',
        updates: [
          {
            issueId: 'TH-1',
            fields: [{ name: 'State', value: 'In Progress' }]
          }
        ]
      };

      await handler(input);

      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        {
          updates: [
            { issueId: 'TH-1', fields: { State: 'In Progress' } }
          ]
        },
        undefined
      );
    });
  });

  describe('backward compatibility', () => {
    it('should work without any optional parameters in uniform mode', async () => {
      bulkUpdateIssuesMock.mockResolvedValue({
        successful: [
          { issueId: 'TH-1', issue: { id: '1', idReadable: 'TH-1' } },
          { issueId: 'TH-2', issue: { id: '2', idReadable: 'TH-2' } }
        ],
        failed: [],
        summary: {
          total: 2,
          succeeded: 2,
          failed: 0,
          duration: 150
        }
      });

      const input = {
        mode: 'uniform',
        issueIds: ['TH-1', 'TH-2'],
        fields: [
          { name: 'State', value: 'In Progress' }
        ]
      };

      const result = await handler(input);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(2);
      expect(result.summary.succeeded).toBe(2);
      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        expect.any(Object),
        undefined
      );
    });

    it('should work without any optional parameters in per-issue mode', async () => {
      bulkUpdateIssuesMock.mockResolvedValue({
        successful: [
          { issueId: 'TH-1', issue: { id: '1', idReadable: 'TH-1' } }
        ],
        failed: [],
        summary: {
          total: 1,
          succeeded: 1,
          failed: 0,
          duration: 100
        }
      });

      const input = {
        mode: 'per-issue',
        updates: [
          {
            issueId: 'TH-1',
            fields: [{ name: 'State', value: 'Done' }]
          }
        ]
      };

      const result = await handler(input);

      expect(result).toBeDefined();
      expect(result.summary.total).toBe(1);
      expect(result.summary.succeeded).toBe(1);
      expect(bulkUpdateIssuesMock).toHaveBeenCalledWith(
        expect.any(Object),
        undefined
      );
    });
  });

  describe('parameter validation', () => {
    it('should throw error when issueIds missing in uniform mode', async () => {
      const input = {
        mode: 'uniform',
        fields: [
          { name: 'State', value: 'In Progress' }
        ]
      };

      await expect(handler(input)).rejects.toThrow('issueIds and fields are required for uniform mode');
    });

    it('should throw error when fields missing in uniform mode', async () => {
      const input = {
        mode: 'uniform',
        issueIds: ['TH-1', 'TH-2']
      };

      await expect(handler(input)).rejects.toThrow('issueIds and fields are required for uniform mode');
    });

    it('should throw error when updates missing in per-issue mode', async () => {
      const input = {
        mode: 'per-issue'
      };

      await expect(handler(input)).rejects.toThrow('updates array is required for per-issue mode');
    });

    it('should throw error for invalid mode', async () => {
      const input = {
        mode: 'invalid',
        issueIds: ['TH-1'],
        fields: [{ name: 'State', value: 'Done' }]
      };

      await expect(handler(input)).rejects.toThrow("Invalid mode: invalid. Must be 'uniform' or 'per-issue'");
    });
  });
});
