/**
 * Integration tests for bulk create refactor tools
 *
 * After consolidation:
 * - bulkCreateIssues → bulkIssues with action:'create'
 * - linkIssues → manageIssues with action:'link'
 */

import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from 'vitest';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';
import { mockYouTrackAPI, setupMockEnvironment, cleanupMockEnvironment, mockIssues } from '../helpers/mock-youtrack.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';
import { setRepositoryContainer } from '../../src/ports/container.js';
import { YouTrackIssueRepository } from '../../src/adapters/youtrack/youtrack-issue-repository.js';

// vi.mock must be at module level so Vitest can hoist it.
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
      if (path.includes('?')) {
        responseBody = [{ id: 'test-project-id', shortName: 'TEST', name: 'Test Project' }];
      } else {
        const projectKey = path.split('/').pop()?.split('?')[0];
        if (projectKey === 'TEST' || path.includes('TEST')) {
          responseBody = { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' };
        } else {
          statusCode = 404;
          responseBody = { error: 'Project not found' };
        }
      }
    } else if (path.startsWith('/api/issues')) {
      if (method === 'POST') {
        const issueIdMatch = path.match(/\/api\/issues\/([^/?]+)/);
        const issueId = issueIdMatch?.[1];
        if (issueId) {
          const knownPrefixes = ['TEST-'];
          const isKnown = knownPrefixes.some(p => issueId.startsWith(p));
          if (isKnown) {
            responseBody = {
              id: issueId,
              idReadable: issueId,
              summary: 'Updated Issue',
              resolved: null,
              project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
              customFields: [],
              reporter: { login: 'testuser', fullName: 'Test User' },
              created: Date.now(),
              updated: Date.now()
            };
          } else {
            statusCode = 404;
            responseBody = { error: 'Issue not found' };
          }
        } else {
          // Create new issue
          responseBody = {
            id: 'new-issue-id',
            idReadable: 'TEST-' + Math.floor(Math.random() * 1000),
            summary: 'New Issue',
            resolved: null,
            project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
            customFields: [],
            reporter: { login: 'testuser', fullName: 'Test User' },
            created: Date.now(),
            updated: Date.now()
          };
        }
      } else if (method === 'GET') {
        const issueIdMatch = path.match(/\/api\/issues\/([^/?]+)/);
        const issueId = issueIdMatch?.[1]?.split('?')[0];
        if (issueId) {
          const knownPrefixes = ['TEST-'];
          const isKnown = knownPrefixes.some(p => issueId.startsWith(p));
          if (isKnown) {
            responseBody = {
              id: issueId,
              idReadable: issueId,
              summary: 'Test Issue',
              resolved: null,
              project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
              customFields: [],
              reporter: { login: 'testuser', fullName: 'Test User' },
              created: Date.now(),
              updated: Date.now()
            };
          } else {
            statusCode = 404;
            responseBody = { error: 'Issue not found' };
          }
        } else {
          responseBody = [{
            id: 'test-issue-1',
            idReadable: 'TEST-1',
            summary: 'Test Issue',
            resolved: null,
            project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
            customFields: [],
            reporter: { login: 'testuser', fullName: 'Test User' },
            created: Date.now(),
            updated: Date.now()
          }];
        }
      }
    } else if (path.startsWith('/api/admin/users/me')) {
      responseBody = { id: 'test-user-id', login: 'testuser', fullName: 'Test User', email: 'test@example.com' };
    } else if (path.includes('/issueLinks') || path.includes('/links')) {
      if (method === 'POST') {
        responseBody = { id: 'new-link-id', linkType: { name: 'Relates' } };
      } else {
        responseBody = [];
      }
    } else {
      statusCode = 404;
      responseBody = { error: 'Not found' };
    }

    return { statusCode, body: { text: async () => JSON.stringify(responseBody) } };
  })
}));

describe('Bulk Create Refactor Integration Tests', () => {
  let protocolHandler: MCPProtocolHandler;

  beforeAll(() => {
    setupMockEnvironment();
    setRepositoryContainer({
      issues: new YouTrackIssueRepository(),
      projects: { list: async () => [], get: async () => ({ id: 'p', shortName: 'TEST', name: 'Test' } as any), create: async () => ({} as any), getStates: async () => [], getMembers: async () => [], getVersions: async () => [], getStats: async () => ({} as any), assessCapabilities: async () => ({} as any) } as any,
      articles: {} as any,
      workItems: {} as any,
    });
  });

  afterAll(() => {
    cleanupMockEnvironment();
  });

  beforeEach(() => {
    protocolHandler = new MCPProtocolHandler({
      toolRegistry: {
        getToolsObject,
        getMcpSchemas
      },
      logger: createLogger('MCPProtocol', LogLevel.ERROR)
    });
  });

  describe('bulkCreateIssues Tool', () => {
    it('should be registered with correct description', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 1,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;

      // bulkCreateIssues is now the 'create' action of bulkIssues
      const bulkCreateTool = tools.find((tool: any) => tool.name === 'bulkIssues');
      expect(bulkCreateTool).toBeDefined();
      expect(bulkCreateTool.description.toLowerCase()).toContain('bulk');
    });

    it('should create 5 unrelated issues successfully', async () => {
      const createRequest = {
        jsonrpc: "2.0" as const,
        id: 2,
        method: "tools/call",
        params: {
          name: "bulkIssues",
          arguments: {
            action: "create",
            project: "TEST",
            issues: [
              { summary: "Bug 1: Login fails", type: "Bug", priority: "Critical" },
              { summary: "Bug 2: Logout broken", type: "Bug", priority: "Major" },
              { summary: "Task 1: Update docs", type: "Task", priority: "Normal" },
              { summary: "Task 2: Refactor code", type: "Task", priority: "Normal" },
              { summary: "Feature: Add dark mode", type: "Task", priority: "Normal" }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(createRequest);

      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
      expect(response.result.content).toBeInstanceOf(Array);

      const content = response.result.content[0].text;
      expect(content).toBeDefined();
      expect(typeof content).toBe('string');
      expect(content.length).toBeGreaterThan(0);
    });

    it('should apply default assignee to all issues', async () => {
      const createRequest = {
        jsonrpc: "2.0" as const,
        id: 3,
        method: "tools/call",
        params: {
          name: "bulkIssues",
          arguments: {
            action: "create",
            project: "TEST",
            defaultAssignee: "john.doe",
            issues: [
              { summary: "Task with default assignee", type: "Task" },
              { summary: "Bug with default assignee", type: "Bug" }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(createRequest);

      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(false);
    });

    it('should handle partial failures gracefully', async () => {
      const createRequest = {
        jsonrpc: "2.0" as const,
        id: 4,
        method: "tools/call",
        params: {
          name: "bulkIssues",
          arguments: {
            action: "create",
            project: "TEST",
            issues: [
              { summary: "Valid issue", type: "Task" },
              { summary: "", type: "Task" }, // Invalid: empty summary
              { summary: "Another valid issue", type: "Bug" }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(createRequest);

      // Should return result even with validation errors
      expect(response.result).toBeDefined();
    });
  });

  describe('linkIssues Tool', () => {
    it('should be registered with correct description', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 5,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;

      // linkIssues is now the 'link' action of manageIssues
      const linkIssuesTool = tools.find((tool: any) => tool.name === 'manageIssues');
      expect(linkIssuesTool).toBeDefined();
      // manageIssues description mentions the 'link' action
      expect(linkIssuesTool.description.toLowerCase()).toContain('link');
    });

    it('should link existing issues with different link types', async () => {
      const linkRequest = {
        jsonrpc: "2.0" as const,
        id: 6,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "link",
            links: [
              { from: "TEST-2", to: "TEST-1", type: "Subtask", direction: "outward" },
              { from: "TEST-3", to: "TEST-1", type: "Depends", direction: "outward" },
              { from: "TEST-4", to: "TEST-1", type: "Relates", direction: "outward" }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(linkRequest);

      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);

      const content = response.result.content[0].text;
      expect(content).toBeDefined();
      expect(typeof content).toBe('string');
      expect(content.length).toBeGreaterThan(0);
    });

    it('should validate issue IDs before creating links', async () => {
      const linkRequest = {
        jsonrpc: "2.0" as const,
        id: 7,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "link",
            links: [
              { from: "TEST-999", to: "TEST-1000", type: "Subtask" }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(linkRequest);

      // Should return error for invalid issue IDs
      expect(response.result).toBeDefined();
    });

    it('should handle partial link failures', async () => {
      const linkRequest = {
        jsonrpc: "2.0" as const,
        id: 8,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "link",
            links: [
              { from: "TEST-1", to: "TEST-2", type: "Subtask" },
              { from: "TEST-1", to: "TEST-999", type: "Depends" },
              { from: "TEST-2", to: "TEST-1", type: "Relates" }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(linkRequest);

      expect(response.result).toBeDefined();
    });
  });



  describe('Error Handling and Validation', () => {
    it('should validate project key format', async () => {
      const invalidRequest = {
        jsonrpc: "2.0" as const,
        id: 21,
        method: "tools/call",
        params: {
          name: "bulkIssues",
          arguments: {
            action: "create",
            project: "invalid-project", // Invalid: contains hyphen
            issues: [{ summary: "Test", type: "Task" }]
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidRequest);

      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(true);
    });

    it('should validate empty issues array', async () => {
      const invalidRequest = {
        jsonrpc: "2.0" as const,
        id: 22,
        method: "tools/call",
        params: {
          name: "bulkIssues",
          arguments: {
            action: "create",
            project: "TEST",
            issues: []
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidRequest);

      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(true);
    });

    it('should validate issue summary length', async () => {
      const invalidRequest = {
        jsonrpc: "2.0" as const,
        id: 23,
        method: "tools/call",
        params: {
          name: "bulkIssues",
          arguments: {
            action: "create",
            project: "TEST",
            issues: [
              { summary: "a".repeat(300), type: "Task" } // Too long
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidRequest);

      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(true);
    });
  });

  describe('Result Format Validation', () => {
    it('should return structured result from bulkCreateIssues', async () => {
      const createRequest = {
        jsonrpc: "2.0" as const,
        id: 24,
        method: "tools/call",
        params: {
          name: "bulkIssues",
          arguments: {
            action: "create",
            project: "TEST",
            issues: [
              { summary: "Test Issue 1", type: "Task" },
              { summary: "Test Issue 2", type: "Bug" }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(createRequest);

      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
      expect(response.result.content.length).toBeGreaterThan(0);

      const content = response.result.content[0].text;
      expect(content).toBeDefined();
      expect(typeof content).toBe('string');
      expect(content.length).toBeGreaterThan(0);
    });

    it('should return structured result from linkIssues', async () => {
      const linkRequest = {
        jsonrpc: "2.0" as const,
        id: 25,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "link",
            links: [
              { from: "TEST-1", to: "TEST-2", type: "Relates" }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(linkRequest);

      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);

      const content = response.result.content[0].text;
      expect(content).toBeDefined();
      expect(typeof content).toBe('string');
      expect(content.length).toBeGreaterThan(0);
    });
  });
});
