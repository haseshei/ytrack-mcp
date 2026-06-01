/**
 * Unit tests for bulkCreateIssues tool
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MCPError, ErrorType } from '../../src/error-handling.js';

// Mock the createIssue function
vi.mock('../../src/youtrack/issues.js', () => ({
  createIssue: vi.fn()
}));

// Mock the validation functions
vi.mock('../../src/tools/validation/issue-validation.js', () => ({
  validateProjectKey: vi.fn(),
  validateIssueSummary: vi.fn(),
  validateIssueDescription: vi.fn(),
  validateIssueTags: vi.fn()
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
    (global as any).__bulkCreateIssuesHandler = handler;
  })
}));

// Mock the repository container — delegate to the youtrack/issues.js mock so
// existing call-site assertions continue to work after the Phase 3 port migration.
vi.mock('../../src/ports/container.js', () => ({
  getRepositoryContainer: vi.fn(),
  setRepositoryContainer: vi.fn()
}));

describe('bulkCreateIssues tool', () => {
  let createIssueMock: any;
  let validateProjectKeyMock: any;
  let validateIssueSummaryMock: any;
  let validateIssueDescriptionMock: any;
  let validateIssueTagsMock: any;
  let handler: any;

  beforeEach(async () => {
    // Clear all mocks
    vi.clearAllMocks();

    // Get mocked functions
    const issuesModule = await import('../../src/youtrack/issues.js');
    createIssueMock = issuesModule.createIssue as any;

    const validationModule = await import('../../src/tools/validation/issue-validation.js');
    validateProjectKeyMock = validationModule.validateProjectKey as any;
    validateIssueSummaryMock = validationModule.validateIssueSummary as any;
    validateIssueDescriptionMock = validationModule.validateIssueDescription as any;
    validateIssueTagsMock = validationModule.validateIssueTags as any;

    // Import the tool to register it
    await import('../../src/tools/issues/bulk-create-issues.js');

    // Get the handler
    handler = (global as any).__bulkCreateIssuesHandler;

    // Set up default mock behavior
    validateProjectKeyMock.mockImplementation(() => {});
    validateIssueSummaryMock.mockImplementation(() => {});
    validateIssueDescriptionMock.mockImplementation(() => {});
    validateIssueTagsMock.mockImplementation(() => {});

    // Set environment variable for URL generation
    process.env.YT_BASE = 'https://track.example.com';

    // Wire the container mock to delegate to the youtrack/issues.js mock above.
    // container.issues.create(project, summary, opts) → createIssueMock(project, summary, description, rest)
    // where rest keeps {} (not undefined) when empty, to match existing assertions.
    const containerModule = await import('../../src/ports/container.js');
    (containerModule.getRepositoryContainer as ReturnType<typeof vi.fn>).mockReturnValue({
      issues: {
        create: (project: string, summary: string, opts?: Record<string, any>) => {
          const { description, ...rest } = opts ?? {};
          return createIssueMock(project, summary, description, rest);
        },
        get: vi.fn(),
        update: vi.fn(),
        search: vi.fn().mockResolvedValue([]),
        bulkCreate: vi.fn().mockResolvedValue([]),
        link: vi.fn().mockResolvedValue(undefined),
        changeState: vi.fn(),
      }
    });
  });

  describe('creating multiple unrelated issues', () => {
    it('should create multiple issues successfully', async () => {
      // Mock successful issue creation
      createIssueMock
        .mockResolvedValueOnce({
          id: '2-100',
          idReadable: 'TH-100',
          summary: 'Bug 1',
          description: 'Description 1'
        })
        .mockResolvedValueOnce({
          id: '2-101',
          idReadable: 'TH-101',
          summary: 'Bug 2',
          description: 'Description 2'
        })
        .mockResolvedValueOnce({
          id: '2-102',
          idReadable: 'TH-102',
          summary: 'Bug 3',
          description: 'Description 3'
        });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Bug 1', description: 'Description 1', type: 'Bug' },
          { summary: 'Bug 2', description: 'Description 2', type: 'Bug' },
          { summary: 'Bug 3', description: 'Description 3', type: 'Bug' }
        ]
      });

      expect(result.created).toHaveLength(3);
      expect(result.failed).toHaveLength(0);
      expect(result.summary).toEqual({
        totalIssues: 3,
        successfulIssues: 3,
        failedIssues: 0
      });

      expect(result.created[0]).toEqual({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Bug 1',
        url: 'https://track.example.com/issue/TH-100'
      });

      expect(createIssueMock).toHaveBeenCalledTimes(3);
    });

    it('should pass correct fields to createIssue', async () => {
      createIssueMock.mockResolvedValue({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Test Issue',
        description: 'Test Description'
      });

      await handler({
        project: 'TH',
        issues: [{
          summary: 'Test Issue',
          description: 'Test Description',
          type: 'Task',
          priority: 'Major',
          estimate: 2.5,
          tags: ['frontend', 'urgent']
        }]
      });

      expect(createIssueMock).toHaveBeenCalledWith(
        'TH',
        'Test Issue',
        'Test Description',
        {
          Type: { name: 'Task', $type: 'EnumBundleElement' },
          Priority: { name: 'Major', $type: 'EnumBundleElement' },
          Estimation: { minutes: 150, $type: 'PeriodIssueCustomField' },
          Tags: [{ name: 'frontend' }, { name: 'urgent' }]
        }
      );
    });

    it('should handle issues without optional fields', async () => {
      createIssueMock.mockResolvedValue({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Simple Issue',
        description: undefined
      });

      await handler({
        project: 'TH',
        issues: [{ summary: 'Simple Issue' }]
      });

      expect(createIssueMock).toHaveBeenCalledWith(
        'TH',
        'Simple Issue',
        undefined,
        {}
      );
    });
  });

  describe('partial failure handling', () => {
    it('should continue creating issues when some fail', async () => {
      createIssueMock
        .mockResolvedValueOnce({
          id: '2-100',
          idReadable: 'TH-100',
          summary: 'Success 1'
        })
        .mockRejectedValueOnce(new Error('Creation failed'))
        .mockResolvedValueOnce({
          id: '2-102',
          idReadable: 'TH-102',
          summary: 'Success 2'
        });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Success 1', type: 'Task' },
          { summary: 'Failed Issue', type: 'Bug' },
          { summary: 'Success 2', type: 'Task' }
        ]
      });

      expect(result.created).toHaveLength(2);
      expect(result.failed).toHaveLength(1);
      expect(result.summary).toEqual({
        totalIssues: 3,
        successfulIssues: 2,
        failedIssues: 1
      });

      expect(result.failed[0]).toEqual({
        summary: 'Failed Issue',
        error: 'Creation failed',
        index: 1
      });
    });

    it('should report all failures with correct indices', async () => {
      createIssueMock
        .mockRejectedValueOnce(new Error('Error 1'))
        .mockResolvedValueOnce({
          id: '2-101',
          idReadable: 'TH-101',
          summary: 'Success'
        })
        .mockRejectedValueOnce(new Error('Error 2'));

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Failed 1' },
          { summary: 'Success' },
          { summary: 'Failed 2' }
        ]
      });

      expect(result.failed).toHaveLength(2);
      expect(result.failed[0]).toEqual({
        summary: 'Failed 1',
        error: 'Error 1',
        index: 0
      });
      expect(result.failed[1]).toEqual({
        summary: 'Failed 2',
        error: 'Error 2',
        index: 2
      });
    });

    it('should handle all issues failing', async () => {
      createIssueMock
        .mockRejectedValueOnce(new Error('Error 1'))
        .mockRejectedValueOnce(new Error('Error 2'))
        .mockRejectedValueOnce(new Error('Error 3'));

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Failed 1' },
          { summary: 'Failed 2' },
          { summary: 'Failed 3' }
        ]
      });

      expect(result.created).toHaveLength(0);
      expect(result.failed).toHaveLength(3);
      expect(result.summary).toEqual({
        totalIssues: 3,
        successfulIssues: 0,
        failedIssues: 3
      });
    });
  });

  describe('default assignee application', () => {
    it('should apply default assignee to all issues', async () => {
      createIssueMock.mockResolvedValue({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Test'
      });

      await handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1' },
          { summary: 'Issue 2' }
        ],
        defaultAssignee: 'john.doe'
      });

      expect(createIssueMock).toHaveBeenCalledTimes(2);
      
      // Check first call
      expect(createIssueMock.mock.calls[0][3]).toEqual({
        Assignee: { login: 'john.doe', $type: 'User' }
      });
      
      // Check second call
      expect(createIssueMock.mock.calls[1][3]).toEqual({
        Assignee: { login: 'john.doe', $type: 'User' }
      });
    });

    it('should allow per-issue assignee to override default', async () => {
      createIssueMock.mockResolvedValue({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Test'
      });

      await handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1' },
          { summary: 'Issue 2', assignee: 'jane.smith' }
        ],
        defaultAssignee: 'john.doe'
      });

      // First issue should use default
      expect(createIssueMock.mock.calls[0][3]).toEqual({
        Assignee: { login: 'john.doe', $type: 'User' }
      });
      
      // Second issue should use override
      expect(createIssueMock.mock.calls[1][3]).toEqual({
        Assignee: { login: 'jane.smith', $type: 'User' }
      });
    });

    it('should not include assignee field when not specified', async () => {
      createIssueMock.mockResolvedValue({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Test'
      });

      await handler({
        project: 'TH',
        issues: [{ summary: 'Issue 1', type: 'Task' }]
      });

      expect(createIssueMock.mock.calls[0][3]).toEqual({
        Type: { name: 'Task', $type: 'EnumBundleElement' }
      });
      expect(createIssueMock.mock.calls[0][3].Assignee).toBeUndefined();
    });
  });

  describe('validation', () => {
    it('should validate project key', async () => {
      createIssueMock.mockResolvedValue({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Test'
      });

      await handler({
        project: 'TH',
        issues: [{ summary: 'Test' }]
      });

      expect(validateProjectKeyMock).toHaveBeenCalledWith('TH');
    });

    it('should throw error for empty issues array', async () => {
      await expect(handler({
        project: 'TH',
        issues: []
      })).rejects.toThrow(MCPError);

      await expect(handler({
        project: 'TH',
        issues: []
      })).rejects.toThrow('Issues array cannot be empty');
    });

    it('should validate each issue summary', async () => {
      createIssueMock.mockResolvedValue({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Test'
      });

      await handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1' },
          { summary: 'Issue 2' }
        ]
      });

      expect(validateIssueSummaryMock).toHaveBeenCalledTimes(2);
      expect(validateIssueSummaryMock).toHaveBeenCalledWith('Issue 1');
      expect(validateIssueSummaryMock).toHaveBeenCalledWith('Issue 2');
    });

    it('should validate issue descriptions when provided', async () => {
      createIssueMock.mockResolvedValue({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Test'
      });

      await handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', description: 'Description 1' },
          { summary: 'Issue 2' }
        ]
      });

      expect(validateIssueDescriptionMock).toHaveBeenCalledTimes(1);
      expect(validateIssueDescriptionMock).toHaveBeenCalledWith('Description 1');
    });

    it('should validate issue tags when provided', async () => {
      createIssueMock.mockResolvedValue({
        id: '2-100',
        idReadable: 'TH-100',
        summary: 'Test'
      });

      await handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', tags: ['tag1', 'tag2'] }
        ]
      });

      expect(validateIssueTagsMock).toHaveBeenCalledWith(['tag1', 'tag2']);
    });

    it('should throw error with issue index when validation fails', async () => {
      validateIssueSummaryMock.mockImplementation((summary: string) => {
        if (summary === 'Bad') {
          throw new MCPError('Invalid summary', ErrorType.PARAMETER_ERROR, {
            code: 'INVALID_SUMMARY',
            details: {},
            suggestions: []
          });
        }
      });

      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Good' },
          { summary: 'Bad' }
        ]
      })).rejects.toThrow('Validation failed for issue at index 1');
    });
  });
});
