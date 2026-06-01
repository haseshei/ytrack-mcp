/**
 * Unit tests for createIssuesWithHierarchy tool
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MCPError, ErrorType } from '../../src/error-handling.js';

// Mock the createIssue function
vi.mock('../../src/youtrack/issues.js', () => ({
  createIssue: vi.fn()
}));

// Mock the issue-links module
vi.mock('../../src/youtrack/issue-links.js', () => ({
  createLink: vi.fn()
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
    (global as any).__createIssuesWithHierarchyHandler = handler;
  })
}));

// Mock the repository container so tools can call getRepositoryContainer() in tests.
vi.mock('../../src/ports/container.js', () => ({
  getRepositoryContainer: vi.fn(),
  setRepositoryContainer: vi.fn()
}));

describe('createIssuesWithHierarchy tool', () => {
  let createIssueMock: any;
  let createLinkMock: any;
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

    const issueLinksModule = await import('../../src/youtrack/issue-links.js');
    createLinkMock = issueLinksModule.createLink as any;

    const validationModule = await import('../../src/tools/validation/issue-validation.js');
    validateProjectKeyMock = validationModule.validateProjectKey as any;
    validateIssueSummaryMock = validationModule.validateIssueSummary as any;
    validateIssueDescriptionMock = validationModule.validateIssueDescription as any;
    validateIssueTagsMock = validationModule.validateIssueTags as any;

    // Import the tool to register it
    await import('../../src/tools/issues/create-issues-with-hierarchy.js');

    // Get the handler
    handler = (global as any).__createIssuesWithHierarchyHandler;

    // Set up default mock behavior
    validateProjectKeyMock.mockImplementation(() => {});
    validateIssueSummaryMock.mockImplementation(() => {});
    validateIssueDescriptionMock.mockImplementation(() => {});
    validateIssueTagsMock.mockImplementation(() => {});
    createLinkMock.mockResolvedValue(undefined);

    // Set environment variable for URL generation
    process.env.YT_BASE = 'https://track.example.com';

    // Wire container mock to delegate to the youtrack/issues.js mock above.
    const containerModule = await import('../../src/ports/container.js');
    (containerModule.getRepositoryContainer as ReturnType<typeof vi.fn>).mockReturnValue({
      issues: {
        create: (project: string, summary: string, opts?: any) =>
          createIssueMock(project, summary, opts),
        get: vi.fn(),
        update: vi.fn(),
        search: vi.fn().mockResolvedValue([]),
        bulkCreate: vi.fn().mockResolvedValue([]),
        link: vi.fn().mockResolvedValue(undefined),
        changeState: vi.fn(),
      }
    });
  });

  describe('creating issues with parent references', () => {
    it('should create issues with parent-child relationships', async () => {
      // Mock issue creation
      createIssueMock
        .mockResolvedValueOnce({
          id: '2-100',
          idReadable: 'TH-100',
          summary: 'Epic',
          description: 'Epic description'
        })
        .mockResolvedValueOnce({
          id: '2-101',
          idReadable: 'TH-101',
          summary: 'Task 1',
          description: 'Task 1 description'
        })
        .mockResolvedValueOnce({
          id: '2-102',
          idReadable: 'TH-102',
          summary: 'Task 2',
          description: 'Task 2 description'
        });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Epic', type: 'Epic' },
          { summary: 'Task 1', type: 'Task', parent: '0' },
          { summary: 'Task 2', type: 'Task', parent: '0' }
        ]
      });

      expect(result.created).toHaveLength(3);
      expect(result.failed).toHaveLength(0);
      expect(result.links).toHaveLength(2);
      expect(result.summary).toEqual({
        totalIssues: 3,
        successfulIssues: 3,
        failedIssues: 0,
        hierarchyLinks: 2
      });

      // Verify subtask links were created
      expect(createLinkMock).toHaveBeenCalledTimes(2);
      expect(createLinkMock).toHaveBeenCalledWith('TH-101', 'TH-100', 'Subtask', 'outward');
      expect(createLinkMock).toHaveBeenCalledWith('TH-102', 'TH-100', 'Subtask', 'outward');
    });

    it('should build hierarchy map correctly', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Epic' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Task 1' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Task 2' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Epic', type: 'Epic' },
          { summary: 'Task 1', type: 'Task', parent: '0' },
          { summary: 'Task 2', type: 'Task', parent: '0' }
        ]
      });

      expect(result.hierarchy).toEqual({
        'TH-100': ['TH-101', 'TH-102']
      });
    });

    it('should handle multi-level hierarchy', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Epic' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Feature' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Task' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Epic', type: 'Epic' },
          { summary: 'Feature', type: 'Feature', parent: '0' },
          { summary: 'Task', type: 'Task', parent: '1' }
        ]
      });

      expect(result.hierarchy).toEqual({
        'TH-100': ['TH-101'],
        'TH-101': ['TH-102']
      });
    });
  });

  describe('validation that at least one parent reference exists', () => {
    it('should throw error when no parent references exist', async () => {
      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', type: 'Task' },
          { summary: 'Issue 2', type: 'Task' }
        ]
      })).rejects.toThrow(MCPError);

      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', type: 'Task' },
          { summary: 'Issue 2', type: 'Task' }
        ]
      })).rejects.toThrow('At least one issue must have a parent reference');
    });

    it('should throw error with suggestions when no hierarchy detected', async () => {
      try {
        await handler({
          project: 'TH',
          issues: [
            { summary: 'Issue 1' },
            { summary: 'Issue 2' }
          ]
        });
        expect.fail('Should have thrown an error');
      } catch (error) {
        expect(error).toBeInstanceOf(MCPError);
        const mcpError = error as MCPError;
        expect(mcpError.code).toBe('NO_HIERARCHY_DETECTED');
        expect(mcpError.suggestions).toBeDefined();
        expect(mcpError.suggestions).toContain("If you don't need parent-child relationships, use bulkCreateIssues tool instead");
      }
    });

    it('should accept issues when at least one has parent reference', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Parent' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Parent', type: 'Epic' },
          { summary: 'Child', type: 'Task', parent: '0' }
        ]
      });

      expect(result.created).toHaveLength(2);
    });

    it('should ignore empty string parent references', async () => {
      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', parent: '' },
          { summary: 'Issue 2', parent: '' }
        ]
      })).rejects.toThrow('At least one issue must have a parent reference');
    });

    it('should ignore null parent references', async () => {
      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', parent: null as any },
          { summary: 'Issue 2', parent: null as any }
        ]
      })).rejects.toThrow('At least one issue must have a parent reference');
    });
  });

  describe('index-based parent references', () => {
    it('should resolve parent by zero-based index', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Parent' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Parent', type: 'Epic' },
          { summary: 'Child', type: 'Task', parent: '0' }
        ]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-101', 'TH-100', 'Subtask', 'outward');
      expect(result.links[0]).toEqual({
        from: 'TH-101',
        to: 'TH-100',
        status: 'created'
      });
    });

    it('should resolve multiple children to same parent by index', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Parent' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child 1' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Child 2' })
        .mockResolvedValueOnce({ id: '2-103', idReadable: 'TH-103', summary: 'Child 3' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Parent', type: 'Epic' },
          { summary: 'Child 1', type: 'Task', parent: '0' },
          { summary: 'Child 2', type: 'Task', parent: '0' },
          { summary: 'Child 3', type: 'Task', parent: '0' }
        ]
      });

      expect(result.hierarchy['TH-100']).toEqual(['TH-101', 'TH-102', 'TH-103']);
    });

    it('should handle index references to later issues', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Child' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Parent' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Child', type: 'Task', parent: '1' },
          { summary: 'Parent', type: 'Epic' }
        ]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-100', 'TH-101', 'Subtask', 'outward');
    });

    it('should handle complex index-based hierarchy', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Epic' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Feature 1' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Feature 2' })
        .mockResolvedValueOnce({ id: '2-103', idReadable: 'TH-103', summary: 'Task 1' })
        .mockResolvedValueOnce({ id: '2-104', idReadable: 'TH-104', summary: 'Task 2' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Epic', type: 'Epic' },
          { summary: 'Feature 1', type: 'Feature', parent: '0' },
          { summary: 'Feature 2', type: 'Feature', parent: '0' },
          { summary: 'Task 1', type: 'Task', parent: '1' },
          { summary: 'Task 2', type: 'Task', parent: '2' }
        ]
      });

      expect(result.hierarchy).toEqual({
        'TH-100': ['TH-101', 'TH-102'],
        'TH-101': ['TH-103'],
        'TH-102': ['TH-104']
      });
    });
  });

  describe('summary-based parent references', () => {
    it('should resolve parent by exact summary text', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Epic Story' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child Task' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Epic Story', type: 'Epic' },
          { summary: 'Child Task', type: 'Task', parent: 'Epic Story' }
        ]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-101', 'TH-100', 'Subtask', 'outward');
      expect(result.links[0]).toEqual({
        from: 'TH-101',
        to: 'TH-100',
        status: 'created'
      });
    });

    it('should resolve multiple children to same parent by summary', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Main Epic' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Task 1' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Task 2' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Main Epic', type: 'Epic' },
          { summary: 'Task 1', type: 'Task', parent: 'Main Epic' },
          { summary: 'Task 2', type: 'Task', parent: 'Main Epic' }
        ]
      });

      expect(result.hierarchy['TH-100']).toEqual(['TH-101', 'TH-102']);
    });

    it('should handle summary references to later issues', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Child' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Parent Epic' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Child', type: 'Task', parent: 'Parent Epic' },
          { summary: 'Parent Epic', type: 'Epic' }
        ]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-100', 'TH-101', 'Subtask', 'outward');
    });

    it('should handle mixed index and summary references', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Epic' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Feature' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Task 1' })
        .mockResolvedValueOnce({ id: '2-103', idReadable: 'TH-103', summary: 'Task 2' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Epic', type: 'Epic' },
          { summary: 'Feature', type: 'Feature', parent: '0' },
          { summary: 'Task 1', type: 'Task', parent: 'Feature' },
          { summary: 'Task 2', type: 'Task', parent: '1' }
        ]
      });

      expect(result.hierarchy).toEqual({
        'TH-100': ['TH-101'],
        'TH-101': ['TH-102', 'TH-103']
      });
    });
  });

  describe('circular reference detection', () => {
    it('should detect direct circular reference', async () => {
      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', parent: '1' },
          { summary: 'Issue 2', parent: '0' }
        ]
      })).rejects.toThrow(MCPError);

      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', parent: '1' },
          { summary: 'Issue 2', parent: '0' }
        ]
      })).rejects.toThrow('Circular parent references detected');
    });

    it('should detect self-referencing issue', async () => {
      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', parent: '0' }
        ]
      })).rejects.toThrow('Circular parent references detected');
    });

    it('should detect circular reference by summary', async () => {
      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Issue A', parent: 'Issue B' },
          { summary: 'Issue B', parent: 'Issue A' }
        ]
      })).rejects.toThrow('Circular parent references detected');
    });

    it('should detect three-way circular reference', async () => {
      await expect(handler({
        project: 'TH',
        issues: [
          { summary: 'Issue A', parent: '2' },
          { summary: 'Issue B', parent: '0' },
          { summary: 'Issue C', parent: '1' }
        ]
      })).rejects.toThrow('Circular parent references detected');
    });

    it('should include cycle path in error message', async () => {
      try {
        await handler({
          project: 'TH',
          issues: [
            { summary: 'Issue A', parent: 'Issue B' },
            { summary: 'Issue B', parent: 'Issue A' }
          ]
        });
        expect.fail('Should have thrown an error');
      } catch (error) {
        expect(error).toBeInstanceOf(MCPError);
        const mcpError = error as MCPError;
        expect(mcpError.message).toContain('Issue A');
        expect(mcpError.message).toContain('Issue B');
      }
    });

    it('should allow valid tree structures without cycles', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Root' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child 1' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Child 2' })
        .mockResolvedValueOnce({ id: '2-103', idReadable: 'TH-103', summary: 'Grandchild' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Root', type: 'Epic' },
          { summary: 'Child 1', type: 'Feature', parent: '0' },
          { summary: 'Child 2', type: 'Feature', parent: '0' },
          { summary: 'Grandchild', type: 'Task', parent: '1' }
        ]
      });

      expect(result.created).toHaveLength(4);
    });
  });

  describe('invalid parent reference handling', () => {
    it('should report failed link when parent reference not found', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Issue 1' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Issue 2' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', type: 'Task' },
          { summary: 'Issue 2', type: 'Task', parent: 'NonExistent' }
        ]
      });

      expect(result.links).toHaveLength(1);
      expect(result.links[0]).toEqual({
        from: 'TH-101',
        to: 'NonExistent',
        status: 'failed',
        error: "Parent reference 'NonExistent' not found"
      });
      expect(result.summary.hierarchyLinks).toBe(0);
    });

    it('should report failed link when index out of range', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Issue 1' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Issue 2' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', type: 'Task' },
          { summary: 'Issue 2', type: 'Task', parent: '99' }
        ]
      });

      expect(result.links[0].status).toBe('failed');
      expect(result.links[0].error).toContain("Parent reference '99' not found");
    });

    it('should continue creating other links when one parent reference fails', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Parent' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child 1' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Child 2' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Parent', type: 'Epic' },
          { summary: 'Child 1', type: 'Task', parent: '0' },
          { summary: 'Child 2', type: 'Task', parent: 'Invalid' }
        ]
      });

      expect(result.links).toHaveLength(2);
      expect(result.links[0].status).toBe('created');
      expect(result.links[1].status).toBe('failed');
      expect(result.summary.hierarchyLinks).toBe(1);
    });

    it('should handle parent reference to failed issue creation', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Issue 1' })
        .mockRejectedValueOnce(new Error('Creation failed'))
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Issue 3' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Issue 1', type: 'Epic' },
          { summary: 'Issue 2', type: 'Feature', parent: '0' },
          { summary: 'Issue 3', type: 'Task', parent: '1' }
        ]
      });

      // Issue 3 references Issue 2 which failed to create
      expect(result.created).toHaveLength(2);
      expect(result.failed).toHaveLength(1);
      // Only one link is attempted (Issue 3 -> Issue 2), and it fails
      expect(result.links).toHaveLength(1);
      expect(result.links[0].status).toBe('failed');
      expect(result.links[0].error).toContain("Parent reference '1' not found");
    });
  });

  describe('subtask link creation', () => {
    it('should create subtask links with correct parameters', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Parent' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child' });

      await handler({
        project: 'TH',
        issues: [
          { summary: 'Parent', type: 'Epic' },
          { summary: 'Child', type: 'Task', parent: '0' }
        ]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-101', 'TH-100', 'Subtask', 'outward');
    });

    it('should report link creation failures', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Parent' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child' });

      createLinkMock.mockRejectedValue(new Error('Link creation failed'));

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Parent', type: 'Epic' },
          { summary: 'Child', type: 'Task', parent: '0' }
        ]
      });

      expect(result.links[0]).toEqual({
        from: 'TH-101',
        to: 'TH-100',
        status: 'failed',
        error: 'Link creation failed'
      });
      expect(result.summary.hierarchyLinks).toBe(0);
    });

    it('should continue creating links when some fail', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Parent' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child 1' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Child 2' });

      createLinkMock
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('Link failed'));

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Parent', type: 'Epic' },
          { summary: 'Child 1', type: 'Task', parent: '0' },
          { summary: 'Child 2', type: 'Task', parent: '0' }
        ]
      });

      expect(result.links).toHaveLength(2);
      expect(result.links[0].status).toBe('created');
      expect(result.links[1].status).toBe('failed');
      expect(result.summary.hierarchyLinks).toBe(1);
    });

    it('should not create links for issues without parent references', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Parent' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child' })
        .mockResolvedValueOnce({ id: '2-102', idReadable: 'TH-102', summary: 'Standalone' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Parent', type: 'Epic' },
          { summary: 'Child', type: 'Task', parent: '0' },
          { summary: 'Standalone', type: 'Task' }
        ]
      });

      expect(result.links).toHaveLength(1);
      expect(createLinkMock).toHaveBeenCalledTimes(1);
    });

    it('should include parent reference in created issue result', async () => {
      createIssueMock
        .mockResolvedValueOnce({ id: '2-100', idReadable: 'TH-100', summary: 'Parent' })
        .mockResolvedValueOnce({ id: '2-101', idReadable: 'TH-101', summary: 'Child' });

      const result = await handler({
        project: 'TH',
        issues: [
          { summary: 'Parent', type: 'Epic' },
          { summary: 'Child', type: 'Task', parent: '0' }
        ]
      });

      expect(result.created[0].parent).toBeUndefined();
      expect(result.created[1].parent).toBe('0');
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
        issues: [
          { summary: 'Parent' },
          { summary: 'Child', parent: '0' }
        ]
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
          { summary: 'Issue 2', parent: '0' }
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
          { summary: 'Issue 2', parent: '0' }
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
          { summary: 'Issue 1', tags: ['tag1', 'tag2'] },
          { summary: 'Issue 2', parent: '0' }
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
          { summary: 'Bad', parent: '0' }
        ]
      })).rejects.toThrow('Validation failed for issue at index 1');
    });
  });
});
