// Integration tests for consolidated search functionality and tool operations
import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from 'vitest';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';
import { setupMockEnvironment, cleanupMockEnvironment } from '../helpers/mock-youtrack.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';

// Top-level hoisted mock — vi.mock() inside a function body is NOT hoisted by vitest,
// so mockYouTrackAPI() never took effect and calls leaked to the real server.
// This mock is the canonical replacement.
vi.mock('undici', () => ({
  Agent: class MockAgent {
    constructor(_opts?: any) {}
    close() { return Promise.resolve(); }
  },
  request: vi.fn(async (url: string, options: any) => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const method = (options?.method || 'GET').toUpperCase();

    const mockIssue = {
      id: 'test-issue-1', idReadable: 'TEST-1', summary: 'Test Issue 1',
      description: 'desc', resolved: null,
      project: { id: 'test-project-id', shortName: 'TEST', name: 'Test Project' },
      customFields: [{ name: 'State', value: { name: 'In Progress', isResolved: false, $type: 'StateBundleElement' }, $type: 'StateIssueCustomField' }],
      reporter: { login: 'testuser', fullName: 'Test User' },
      created: Date.now(), updated: Date.now()
    };
    const mockProject = { id: 'test-project-id', shortName: 'TEST', name: 'Test Project', description: 'A test project' };
    const mockUser = { id: 'test-user-id', login: 'testuser', fullName: 'Test User', email: 'test@example.com' };

    let statusCode = 200;
    let responseBody: any = {};

    if (path.startsWith('/api/admin/projects')) {
      responseBody = method === 'GET' ? [mockProject] : mockProject;
    } else if (path.startsWith('/api/issues')) {
      if (method === 'GET') {
        // search or single
        responseBody = path.includes('?') ? [mockIssue] : mockIssue;
      } else {
        // create / update / state change
        responseBody = mockIssue;
      }
    } else if (path.startsWith('/api/admin/users/me')) {
      responseBody = mockUser;
    } else if (path.startsWith('/api/articles')) {
      responseBody = [];
    } else if (path.startsWith('/api/tags')) {
      responseBody = [];
    } else {
      statusCode = 404;
      responseBody = { error: 'Not found' };
    }

    return { statusCode, body: { text: async () => JSON.stringify(responseBody) } };
  })
}));

describe('Consolidated Tools Integration Tests', () => {
  let protocolHandler: MCPProtocolHandler;

  beforeAll(() => {
    // Setup environment variables
    setupMockEnvironment();
    // NOTE: mockYouTrackAPI() is intentionally NOT called here — its vi.mock() is not
    // hoisted and the top-level mock above supersedes it.
  });

  afterAll(() => {
    // Cleanup mock environment
    cleanupMockEnvironment();
  });

  beforeEach(() => {
    protocolHandler = new MCPProtocolHandler({
      toolRegistry: {
        getToolsObject,
        getMcpSchemas
      },
      logger: createLogger('MCPProtocol', LogLevel.ERROR) // Use ERROR level to reduce test noise
    });
  });

  describe('Consolidated Search Functionality', () => {
    it('should provide unified searchIssues tool', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 1,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const searchTool = tools.find((tool: any) => tool.name === 'searchIssues');
      expect(searchTool).toBeDefined();
      
      // Verify it supports all search parameters
      const inputSchema = searchTool.inputSchema;
      expect(inputSchema.properties.query).toBeDefined(); // YouTrack query syntax
      expect(inputSchema.properties.project).toBeDefined(); // Filter by project
      expect(inputSchema.properties.assignee).toBeDefined(); // Filter by assignee
      expect(inputSchema.properties.state).toBeDefined(); // Filter by state
      expect(inputSchema.properties.recent).toBeDefined(); // Recent filter
      expect(inputSchema.properties.limit).toBeDefined(); // Result limit
    });

    it('should handle search by project parameter', async () => {
      const searchRequest = {
        jsonrpc: "2.0" as const,
        id: 2,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            project: "TEST",
            limit: 10
          }
        }
      };

      const response = await protocolHandler.handleMessage(searchRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
      expect(response.result.isError).toBeDefined();
      expect(typeof response.result.isError).toBe('boolean');
    });

    it('should handle search by assignee parameter', async () => {
      const searchRequest = {
        jsonrpc: "2.0" as const,
        id: 3,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            assignee: "me",
            limit: 5
          }
        }
      };

      const response = await protocolHandler.handleMessage(searchRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });

    it('should handle search by state parameter', async () => {
      const searchRequest = {
        jsonrpc: "2.0" as const,
        id: 4,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            state: "Open",
            limit: 10
          }
        }
      };

      const response = await protocolHandler.handleMessage(searchRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });

    it('should handle recent issues filter', async () => {
      const searchRequest = {
        jsonrpc: "2.0" as const,
        id: 5,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            recent: 7, // Last 7 days
            limit: 10
          }
        }
      };

      const response = await protocolHandler.handleMessage(searchRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });

    it('should handle YouTrack query syntax', async () => {
      const searchRequest = {
        jsonrpc: "2.0" as const,
        id: 6,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            query: "project: TEST #Unresolved assignee: me",
            limit: 10
          }
        }
      };

      const response = await protocolHandler.handleMessage(searchRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });

    it('should handle combined search parameters', async () => {
      const searchRequest = {
        jsonrpc: "2.0" as const,
        id: 7,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            project: "TEST",
            assignee: "me",
            state: "Open",
            limit: 5
          }
        }
      };

      const response = await protocolHandler.handleMessage(searchRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });
  });

  describe('Enhanced Project Tool', () => {
    it('should provide manageProjects with action-based operations', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 8,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const projectTool = tools.find((tool: any) => tool.name === 'manageProjects');
      expect(projectTool).toBeDefined();
      
      // Verify action-based parameters
      const inputSchema = projectTool.inputSchema;
      expect(inputSchema.properties.action).toBeDefined();
    });

    it('should handle project list action', async () => {
      const projectRequest = {
        jsonrpc: "2.0" as const,
        id: 9,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: {
            action: "list"
          }
        }
      };

      const response = await protocolHandler.handleMessage(projectRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });

    it('should handle project get action', async () => {
      const projectRequest = {
        jsonrpc: "2.0" as const,
        id: 10,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: {
            action: "get",
            projectKey: "TEST"
          }
        }
      };

      const response = await protocolHandler.handleMessage(projectRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });
  });

  describe('Consolidated Work Items Tool', () => {
    it('should provide manageWorkItems with action-based operations', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 11,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const workItemsTool = tools.find((tool: any) => tool.name === 'manageWorkItems');
      expect(workItemsTool).toBeDefined();
      
      // Verify action-based parameters
      const inputSchema = workItemsTool.inputSchema;
      expect(inputSchema.properties.action).toBeDefined();
      expect(inputSchema.properties.issueId).toBeDefined();
      expect(inputSchema.properties.minutes).toBeDefined();
      expect(inputSchema.properties.description).toBeDefined();
    });

    it('should handle get work items action', async () => {
      const workItemsRequest = {
        jsonrpc: "2.0" as const,
        id: 12,
        method: "tools/call",
        params: {
          name: "manageWorkItems",
          arguments: {
            action: "get",
            issueId: "TEST-1"
          }
        }
      };

      const response = await protocolHandler.handleMessage(workItemsRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });

    it('should handle add work item action', async () => {
      const workItemsRequest = {
        jsonrpc: "2.0" as const,
        id: 13,
        method: "tools/call",
        params: {
          name: "manageWorkItems",
          arguments: {
            action: "add",
            issueId: "TEST-1",
            minutes: 60,
            description: "Development work"
          }
        }
      };

      const response = await protocolHandler.handleMessage(workItemsRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });

    it('should handle total time calculation', async () => {
      const workItemsRequest = {
        jsonrpc: "2.0" as const,
        id: 14,
        method: "tools/call",
        params: {
          name: "manageWorkItems",
          arguments: {
            action: "total",
            issueId: "TEST-1"
          }
        }
      };

      const response = await protocolHandler.handleMessage(workItemsRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });
  });

  describe('Enhanced State Management', () => {
    it('should provide changeIssueState with assignment support', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 15,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const stateTool = tools.find((tool: any) => tool.name === 'changeIssueState');
      expect(stateTool).toBeDefined();
      
      // Verify combined state and assignment parameters
      const inputSchema = stateTool.inputSchema;
      expect(inputSchema.properties.id).toBeDefined();
      expect(inputSchema.properties.state).toBeDefined();
      expect(inputSchema.properties.assignee).toBeDefined();
      expect(inputSchema.properties.comment).toBeDefined();
    });

    it('should handle state change with assignment', async () => {
      const stateRequest = {
        jsonrpc: "2.0" as const,
        id: 16,
        method: "tools/call",
        params: {
          name: "changeIssueState",
          arguments: {
            id: "TEST-1",
            state: "In Progress",
            assignee: "developer"
          }
        }
      };

      const response = await protocolHandler.handleMessage(stateRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });

    it('should handle state change with comment', async () => {
      const stateRequest = {
        jsonrpc: "2.0" as const,
        id: 17,
        method: "tools/call",
        params: {
          name: "changeIssueState",
          arguments: {
            id: "TEST-1",
            state: "Blocked",
            comment: "Waiting for external dependency"
          }
        }
      };

      const response = await protocolHandler.handleMessage(stateRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });
  });

  describe('Parameter Mapping and Validation', () => {
    it('should validate required parameters', async () => {
      const invalidRequest = {
        jsonrpc: "2.0" as const,
        id: 18,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            limit: "invalid" // Should be number
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidRequest);
      
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32603); // Internal error (validation error)
    });

    it('should handle optional parameters correctly', async () => {
      const requestWithOptionals = {
        jsonrpc: "2.0" as const,
        id: 19,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: {
            action: "get",
            projectKey: "TEST"
          }
        }
      };

      const response = await protocolHandler.handleMessage(requestWithOptionals);
      
      expect(response.result).toBeDefined();
      expect(response.error).toBeUndefined();
    });

    it('should validate parameter types', async () => {
      const invalidTypeRequest = {
        jsonrpc: "2.0" as const,
        id: 20,
        method: "tools/call",
        params: {
          name: "manageWorkItems",
          arguments: {
            action: "add",
            issueId: "TEST-1",
            minutes: "sixty" // Should be number
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidTypeRequest);
      
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32603); // Internal error (validation error)
    });

    it('should validate enum values', async () => {
      const invalidEnumRequest = {
        jsonrpc: "2.0" as const,
        id: 21,
        method: "tools/call",
        params: {
          name: "manageWorkItems",
          arguments: {
            action: "invalid_action", // Should be add/get/update/delete/total
            issueId: "TEST-1"
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidEnumRequest);
      
      // Should succeed but return error in result (validation happens in tool)
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(true);
    });
  });

  describe('Issue Creation Tools', () => {
    it('should provide createIssue and bulk creation tools', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 22,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const createIssueTool = tools.find((tool: any) => tool.name === 'createIssue');
      expect(createIssueTool).toBeDefined();
      
      const bulkCreateTool = tools.find((tool: any) => tool.name === 'bulkCreateIssues');
      expect(bulkCreateTool).toBeDefined();
      
      // Verify createIssue parameters
      const createIssueSchema = createIssueTool.inputSchema;
      expect(createIssueSchema.properties.project).toBeDefined();
      expect(createIssueSchema.properties.summary).toBeDefined();
      
      // Verify bulkCreateIssues parameters
      const bulkSchema = bulkCreateTool.inputSchema;
      expect(bulkSchema.properties.project).toBeDefined();
      expect(bulkSchema.properties.issues).toBeDefined();
    });

    it('should handle single issue creation', async () => {
      const createRequest = {
        jsonrpc: "2.0" as const,
        id: 23,
        method: "tools/call",
        params: {
          name: "createIssue",
          arguments: {
            project: "TEST",
            summary: "Test issue creation",
            description: "Testing single issue creation functionality",
            type: "Task",
            priority: "Normal"
          }
        }
      };

      const response = await protocolHandler.handleMessage(createRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
      expect(response.result.isError).toBeDefined();
      expect(typeof response.result.isError).toBe('boolean');
    });

    it('should handle bulk issue creation', async () => {
      const bulkRequest = {
        jsonrpc: "2.0" as const,
        id: 24,
        method: "tools/call",
        params: {
          name: "bulkCreateIssues",
          arguments: {
            project: "TEST",
            issues: [
              {
                summary: "Bug 1: Login fails",
                type: "Bug",
                priority: "High"
              },
              {
                summary: "Task 1: Update docs",
                type: "Task",
                priority: "Normal"
              },
              {
                summary: "Feature: Add dark mode",
                type: "Feature",
                priority: "Normal"
              }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(bulkRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
      expect(response.result.isError).toBeDefined();
      expect(typeof response.result.isError).toBe('boolean');
    });
  });

  describe('Consolidated manageComments Tool', () => {
    it('should provide manageComments with action-based operations', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 27,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const manageCommentsTool = tools.find((tool: any) => tool.name === 'manageComments');
      expect(manageCommentsTool).toBeDefined();
      
      // Verify action-based parameters
      const inputSchema = manageCommentsTool.inputSchema;
      expect(inputSchema.properties.action).toBeDefined();
      expect(inputSchema.properties.issueId).toBeDefined();
    });

    it('should handle get comments action', async () => {
      const getCommentsRequest = {
        jsonrpc: "2.0" as const,
        id: 28,
        method: "tools/call",
        params: {
          name: "manageComments",
          arguments: {
            action: "get",
            issueId: "TEST-1"
          }
        }
      };

      const response = await protocolHandler.handleMessage(getCommentsRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
      // Note: isError may be true if issue doesn't exist, which is expected
    });

    it('should handle add comment action', async () => {
      const addCommentRequest = {
        jsonrpc: "2.0" as const,
        id: 29,
        method: "tools/call",
        params: {
          name: "manageComments",
          arguments: {
            action: "add",
            issueId: "TEST-1",
            text: "This is a test comment"
          }
        }
      };

      const response = await protocolHandler.handleMessage(addCommentRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
      // Note: isError may be true if issue doesn't exist, which is expected
    });

    it('should validate required parameters for add action', async () => {
      const invalidAddRequest = {
        jsonrpc: "2.0" as const,
        id: 30,
        method: "tools/call",
        params: {
          name: "manageComments",
          arguments: {
            action: "add",
            issueId: "TEST-1"
            // Missing required 'text' parameter
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidAddRequest);
      
      // Should return validation error in result
      expect(response.result).toBeDefined();
      expect(response.result.isError).toBe(true);
    });
  });

  describe('Original Capabilities Preservation', () => {
    it('should maintain all core YouTrack operations', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 31,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const toolNames = response.result.tools.map((tool: any) => tool.name);

      // Core issue operations
      expect(toolNames).toContain('searchIssues');
      expect(toolNames).toContain('getIssue');
      expect(toolNames).toContain('createIssue');
      expect(toolNames).toContain('bulkCreateIssues');
      expect(toolNames).toContain('linkIssues');
      expect(toolNames).toContain('createIssuesWithHierarchy');
      expect(toolNames).toContain('updateIssue');
      expect(toolNames).toContain('bulkUpdateIssues');

      // Project operations
      expect(toolNames).toContain('manageProjects');

      // Workflow operations
      expect(toolNames).toContain('changeIssueState');

      // Communication operations
      expect(toolNames).toContain('manageComments');

      // Time tracking operations
      expect(toolNames).toContain('manageWorkItems');

      // Attachment operations
      expect(toolNames).toContain('getAttachments');

      // User operations
      expect(toolNames).toContain('getCurrentUser');
    });

    it('should provide equivalent functionality to legacy tools', async () => {
      // Test that searchIssues can handle what used to be separate tools
      const searches = [
        { assignee: "me" }, // Replaces getMyIssues
        { recent: 7 }, // Replaces getRecentIssues
        { project: "TEST" }, // Replaces getIssuesByProject
        { state: "Open" }, // Replaces getIssuesByState
        { query: "#Unresolved" } // Replaces getUnresolvedIssues
      ];

      for (let i = 0; i < searches.length; i++) {
        const searchRequest = {
          jsonrpc: "2.0" as const,
          id: 23 + i,
          method: "tools/call",
          params: {
            name: "searchIssues",
            arguments: { ...searches[i], limit: 5 }
          }
        };

        const response = await protocolHandler.handleMessage(searchRequest);
        expect(response.result).toBeDefined();
        expect(response.result.content).toBeInstanceOf(Array);
      }
    });

    it('should handle all work item operations through manageWorkItems', async () => {
      const operations = ['get', 'add', 'total'];

      for (let i = 0; i < operations.length; i++) {
        const workItemRequest = {
          jsonrpc: "2.0" as const,
          id: 28 + i,
          method: "tools/call",
          params: {
            name: "manageWorkItems",
            arguments: {
              action: operations[i],
              issueId: "TEST-1",
              ...(operations[i] === 'add' ? { minutes: 30, description: "Test work" } : {})
            }
          }
        };

        const response = await protocolHandler.handleMessage(workItemRequest);
        expect(response.result).toBeDefined();
        expect(response.result.content).toBeInstanceOf(Array);
      }
    });
  });
});