/**
 * Unit tests for linkIssues tool
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MCPError, ErrorType } from '../../src/error-handling.js';

// Mock the issue-links module
vi.mock('../../src/youtrack/issue-links.js', () => ({
  createLink: vi.fn(),
  validateIssueIds: vi.fn(),
  LinkDirection: {
    OUTWARD: 'outward',
    INWARD: 'inward'
  }
}));

// Mock the validation functions
vi.mock('../../src/tools/validation/issue-validation.js', () => ({
  validateProjectKey: vi.fn()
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
  registerTool: vi.fn((_name, _description, _category, _schema, handler) => {
    // Store the handler for testing
    (global as any).__linkIssuesHandler = handler;
  })
}));

describe('linkIssues tool', () => {
  let createLinkMock: any;
  let validateIssueIdsMock: any;
  let validateProjectKeyMock: any;
  let handler: any;

  beforeEach(async () => {
    // Clear all mocks
    vi.clearAllMocks();

    // Get mocked functions
    const issueLinksModule = await import('../../src/youtrack/issue-links.js');
    createLinkMock = issueLinksModule.createLink as any;
    validateIssueIdsMock = issueLinksModule.validateIssueIds as any;

    const validationModule = await import('../../src/tools/validation/issue-validation.js');
    validateProjectKeyMock = validationModule.validateProjectKey as any;

    // Import the tool to register it
    await import('../../src/tools/issues/link-issues.js');

    // Get the handler
    handler = (global as any).__linkIssuesHandler;

    // Set up default mock behavior
    validateProjectKeyMock.mockImplementation(() => {});
    validateIssueIdsMock.mockResolvedValue({ valid: [], invalid: [] });
    createLinkMock.mockResolvedValue(undefined);
  });

  describe('creating subtask links between existing issues', () => {
    it('should create a subtask link successfully', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456'],
        invalid: []
      });

      const result = await handler({
        project: 'TH',
        links: [{
          from: 'TH-123',
          to: 'TH-456',
          type: 'Subtask',
          direction: 'outward'
        }]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-123', 'TH-456', 'Subtask', 'outward');
      expect(result.links).toHaveLength(1);
      expect(result.links[0]).toEqual({
        from: 'TH-123',
        to: 'TH-456',
        type: 'Subtask',
        status: 'created'
      });
      expect(result.summary).toEqual({
        totalLinks: 1,
        successfulLinks: 1,
        failedLinks: 0
      });
    });

    it('should create multiple subtask links', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-100', 'TH-101', 'TH-102'],
        invalid: []
      });

      const result = await handler({
        project: 'TH',
        links: [
          { from: 'TH-101', to: 'TH-100', type: 'Subtask' },
          { from: 'TH-102', to: 'TH-100', type: 'Subtask' }
        ]
      });

      expect(createLinkMock).toHaveBeenCalledTimes(2);
      expect(result.links).toHaveLength(2);
      expect(result.summary.successfulLinks).toBe(2);
    });

    it('should use default outward direction when not specified', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456'],
        invalid: []
      });

      await handler({
        project: 'TH',
        links: [{
          from: 'TH-123',
          to: 'TH-456',
          type: 'Subtask'
        }]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-123', 'TH-456', 'Subtask', 'outward');
    });
  });

  describe('creating dependency links', () => {
    it('should create a depends link successfully', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456'],
        invalid: []
      });

      const result = await handler({
        project: 'TH',
        links: [{
          from: 'TH-123',
          to: 'TH-456',
          type: 'Depends',
          direction: 'outward'
        }]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-123', 'TH-456', 'Depends', 'outward');
      expect(result.links[0].status).toBe('created');
    });

    it('should create multiple dependency links', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-100', 'TH-101', 'TH-102', 'TH-103'],
        invalid: []
      });

      const result = await handler({
        project: 'TH',
        links: [
          { from: 'TH-101', to: 'TH-100', type: 'Depends' },
          { from: 'TH-102', to: 'TH-100', type: 'Depends' },
          { from: 'TH-103', to: 'TH-101', type: 'Depends' }
        ]
      });

      expect(createLinkMock).toHaveBeenCalledTimes(3);
      expect(result.summary.successfulLinks).toBe(3);
    });

    it('should handle inward direction for depends links', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456'],
        invalid: []
      });

      await handler({
        project: 'TH',
        links: [{
          from: 'TH-123',
          to: 'TH-456',
          type: 'Depends',
          direction: 'inward'
        }]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-123', 'TH-456', 'Depends', 'inward');
    });
  });

  describe('creating custom link types', () => {
    it('should create a relates link', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456'],
        invalid: []
      });

      const result = await handler({
        project: 'TH',
        links: [{
          from: 'TH-123',
          to: 'TH-456',
          type: 'Relates'
        }]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-123', 'TH-456', 'Relates', 'outward');
      expect(result.links[0].status).toBe('created');
    });

    it('should create a duplicates link', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456'],
        invalid: []
      });

      const result = await handler({
        project: 'TH',
        links: [{
          from: 'TH-123',
          to: 'TH-456',
          type: 'Duplicates'
        }]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-123', 'TH-456', 'Duplicates', 'outward');
      expect(result.links[0].status).toBe('created');
    });

    it('should create custom project-specific link types', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456'],
        invalid: []
      });

      const result = await handler({
        project: 'TH',
        links: [{
          from: 'TH-123',
          to: 'TH-456',
          type: 'CustomLinkType'
        }]
      });

      expect(createLinkMock).toHaveBeenCalledWith('TH-123', 'TH-456', 'CustomLinkType', 'outward');
      expect(result.links[0].status).toBe('created');
    });

    it('should handle mixed link types in one operation', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-100', 'TH-101', 'TH-102', 'TH-103'],
        invalid: []
      });

      const result = await handler({
        project: 'TH',
        links: [
          { from: 'TH-101', to: 'TH-100', type: 'Subtask' },
          { from: 'TH-102', to: 'TH-101', type: 'Depends' },
          { from: 'TH-103', to: 'TH-102', type: 'Relates' }
        ]
      });

      expect(createLinkMock).toHaveBeenCalledTimes(3);
      expect(result.summary.successfulLinks).toBe(3);
    });
  });

  describe('validation of issue IDs', () => {
    it('should validate all issue IDs before creating links', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456', 'TH-789'],
        invalid: []
      });

      await handler({
        project: 'TH',
        links: [
          { from: 'TH-123', to: 'TH-456', type: 'Subtask' },
          { from: 'TH-789', to: 'TH-456', type: 'Subtask' }
        ]
      });

      expect(validateIssueIdsMock).toHaveBeenCalledWith(['TH-123', 'TH-456', 'TH-789']);
    });

    it('should collect unique issue IDs from all links', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-100', 'TH-101', 'TH-102'],
        invalid: []
      });

      await handler({
        project: 'TH',
        links: [
          { from: 'TH-101', to: 'TH-100', type: 'Subtask' },
          { from: 'TH-102', to: 'TH-100', type: 'Subtask' },
          { from: 'TH-101', to: 'TH-102', type: 'Depends' }
        ]
      });

      // Should validate unique IDs only
      const calledWith = validateIssueIdsMock.mock.calls[0][0];
      expect(calledWith).toHaveLength(3);
      expect(calledWith).toContain('TH-100');
      expect(calledWith).toContain('TH-101');
      expect(calledWith).toContain('TH-102');
    });

    it('should validate project key', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456'],
        invalid: []
      });

      await handler({
        project: 'TH',
        links: [{ from: 'TH-123', to: 'TH-456', type: 'Subtask' }]
      });

      expect(validateProjectKeyMock).toHaveBeenCalledWith('TH');
    });
  });

  describe('handling of invalid issue IDs', () => {
    it('should throw error when issue IDs do not exist', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123'],
        invalid: ['TH-999']
      });

      await expect(handler({
        project: 'TH',
        links: [{ from: 'TH-123', to: 'TH-999', type: 'Subtask' }]
      })).rejects.toThrow(MCPError);

      await expect(handler({
        project: 'TH',
        links: [{ from: 'TH-123', to: 'TH-999', type: 'Subtask' }]
      })).rejects.toThrow('1 issue ID(s) do not exist: TH-999');
    });

    it('should throw error with all invalid issue IDs', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123'],
        invalid: ['TH-999', 'TH-888', 'TH-777']
      });

      await expect(handler({
        project: 'TH',
        links: [
          { from: 'TH-123', to: 'TH-999', type: 'Subtask' },
          { from: 'TH-888', to: 'TH-777', type: 'Depends' }
        ]
      })).rejects.toThrow('3 issue ID(s) do not exist: TH-999, TH-888, TH-777');
    });

    it('should not create any links when validation fails', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123'],
        invalid: ['TH-999']
      });

      try {
        await handler({
          project: 'TH',
          links: [{ from: 'TH-123', to: 'TH-999', type: 'Subtask' }]
        });
      } catch (error) {
        // Expected to throw
      }

      expect(createLinkMock).not.toHaveBeenCalled();
    });

    it('should include suggestions in error for invalid IDs', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: [],
        invalid: ['TH-999']
      });

      try {
        await handler({
          project: 'TH',
          links: [{ from: 'TH-999', to: 'TH-123', type: 'Subtask' }]
        });
        expect.fail('Should have thrown an error');
      } catch (error) {
        expect(error).toBeInstanceOf(MCPError);
        const mcpError = error as MCPError;
        expect(mcpError.suggestions).toBeDefined();
        expect(mcpError.suggestions).toContain('Verify that all issue IDs are correct and exist in YouTrack');
      }
    });
  });

  describe('handling of invalid link types', () => {
    it('should report failed links when link type is not available', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456'],
        invalid: []
      });

      createLinkMock.mockRejectedValue(new Error('Link type not found'));

      const result = await handler({
        project: 'TH',
        links: [{
          from: 'TH-123',
          to: 'TH-456',
          type: 'InvalidLinkType'
        }]
      });

      expect(result.links[0]).toEqual({
        from: 'TH-123',
        to: 'TH-456',
        type: 'InvalidLinkType',
        status: 'failed',
        error: 'Link type not found'
      });
      expect(result.summary.failedLinks).toBe(1);
      expect(result.configurationIssues.missingLinkTypes).toContain('InvalidLinkType');
    });

    it('should continue creating other links when one link type fails', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-100', 'TH-101', 'TH-102'],
        invalid: []
      });

      createLinkMock
        .mockResolvedValueOnce(undefined) // First link succeeds
        .mockRejectedValueOnce(new Error('Link type unavailable')) // Second link fails
        .mockResolvedValueOnce(undefined); // Third link succeeds

      const result = await handler({
        project: 'TH',
        links: [
          { from: 'TH-101', to: 'TH-100', type: 'Subtask' },
          { from: 'TH-102', to: 'TH-100', type: 'InvalidType' },
          { from: 'TH-102', to: 'TH-101', type: 'Depends' }
        ]
      });

      expect(result.summary.successfulLinks).toBe(2);
      expect(result.summary.failedLinks).toBe(1);
      expect(result.links[0].status).toBe('created');
      expect(result.links[1].status).toBe('failed');
      expect(result.links[2].status).toBe('created');
    });

    it('should identify missing link types in configuration issues', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-123', 'TH-456', 'TH-789'],
        invalid: []
      });

      createLinkMock
        .mockRejectedValueOnce(new Error('Link type not found'))
        .mockRejectedValueOnce(new Error('Link type unavailable'));

      const result = await handler({
        project: 'TH',
        links: [
          { from: 'TH-123', to: 'TH-456', type: 'CustomType1' },
          { from: 'TH-789', to: 'TH-456', type: 'CustomType2' }
        ]
      });

      expect(result.configurationIssues.missingLinkTypes).toHaveLength(2);
      expect(result.configurationIssues.missingLinkTypes).toContain('CustomType1');
      expect(result.configurationIssues.missingLinkTypes).toContain('CustomType2');
    });

    it('should handle partial failures with detailed error messages', async () => {
      validateIssueIdsMock.mockResolvedValue({
        valid: ['TH-100', 'TH-101', 'TH-102'],
        invalid: []
      });

      createLinkMock
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('Permission denied'))
        .mockRejectedValueOnce(new Error('Link already exists'));

      const result = await handler({
        project: 'TH',
        links: [
          { from: 'TH-101', to: 'TH-100', type: 'Subtask' },
          { from: 'TH-102', to: 'TH-100', type: 'Depends' },
          { from: 'TH-102', to: 'TH-101', type: 'Relates' }
        ]
      });

      expect(result.links[1].error).toBe('Permission denied');
      expect(result.links[2].error).toBe('Link already exists');
    });
  });

  describe('validation errors', () => {
    it('should throw error for empty links array', async () => {
      await expect(handler({
        project: 'TH',
        links: []
      })).rejects.toThrow(MCPError);

      await expect(handler({
        project: 'TH',
        links: []
      })).rejects.toThrow('Links array cannot be empty');
    });

    it('should throw error with suggestions for empty links array', async () => {
      try {
        await handler({
          project: 'TH',
          links: []
        });
        expect.fail('Should have thrown an error');
      } catch (error) {
        expect(error).toBeInstanceOf(MCPError);
        const mcpError = error as MCPError;
        expect(mcpError.suggestions).toBeDefined();
        expect(mcpError.suggestions).toContain('Provide at least one link specification in the links array');
      }
    });
  });
});
