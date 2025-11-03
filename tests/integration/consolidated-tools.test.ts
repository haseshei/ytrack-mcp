// Integration tests for consolidated search functionality and tool operations
import { describe, it, expect, beforeEach } from 'vitest';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';

describe('Consolidated Tools Integration Tests', () => {
  let protocolHandler: MCPProtocolHandler;

  beforeEach(() => {
    protocolHandler = new MCPProtocolHandler();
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
      expect(response.result.isError).toBe(false);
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
    it('should provide getProject with optional metadata includes', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 8,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const projectTool = tools.find((tool: any) => tool.name === 'getProject');
      expect(projectTool).toBeDefined();
      
      // Verify optional includes
      const inputSchema = projectTool.inputSchema;
      expect(inputSchema.properties.includeStates).toBeDefined();
      expect(inputSchema.properties.includeMembers).toBeDefined();
      expect(inputSchema.properties.includeVersions).toBeDefined();
      expect(inputSchema.properties.includeStats).toBeDefined();
    });

    it('should handle project details with states', async () => {
      const projectRequest = {
        jsonrpc: "2.0" as const,
        id: 9,
        method: "tools/call",
        params: {
          name: "getProject",
          arguments: {
            projectKey: "TEST",
            includeStates: true
          }
        }
      };

      const response = await protocolHandler.handleMessage(projectRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
    });

    it('should handle project details with members', async () => {
      const projectRequest = {
        jsonrpc: "2.0" as const,
        id: 10,
        method: "tools/call",
        params: {
          name: "getProject",
          arguments: {
            projectKey: "TEST",
            includeMembers: true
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
      expect(response.error.code).toBe(-32602); // Invalid params
    });

    it('should handle optional parameters correctly', async () => {
      const requestWithOptionals = {
        jsonrpc: "2.0" as const,
        id: 19,
        method: "tools/call",
        params: {
          name: "getProject",
          arguments: {
            projectKey: "TEST"
            // All include flags are optional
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
      expect(response.error.code).toBe(-32602); // Invalid params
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
      
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32602); // Invalid params
    });
  });

  describe('Enhanced manageIssues Tool', () => {
    it('should provide manageIssues with action-based operations', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 22,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      const manageIssuesTool = tools.find((tool: any) => tool.name === 'manageIssues');
      expect(manageIssuesTool).toBeDefined();
      
      // Verify action-based parameters
      const inputSchema = manageIssuesTool.inputSchema;
      expect(inputSchema.properties.action).toBeDefined();
      expect(inputSchema.properties.action.enum).toContain('create');
      expect(inputSchema.properties.action.enum).toContain('createHierarchy');
      expect(inputSchema.properties.project).toBeDefined();
      expect(inputSchema.properties.tasks).toBeDefined();
    });

    it('should handle single issue creation', async () => {
      const createRequest = {
        jsonrpc: "2.0" as const,
        id: 23,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "create",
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
      expect(response.result.isError).toBe(false);
    });

    it('should handle bulk task hierarchy creation', async () => {
      const hierarchyRequest = {
        jsonrpc: "2.0" as const,
        id: 24,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "createHierarchy",
            project: "TEST",
            tasks: [
              {
                summary: "Epic: User Authentication",
                type: "Epic",
                priority: "High"
              },
              {
                summary: "Implement login form",
                type: "Story",
                priority: "Normal",
                parent: "Epic: User Authentication",
                estimate: 8
              },
              {
                summary: "Add password validation",
                type: "Task",
                priority: "Normal",
                parent: "Implement login form",
                estimate: 4
              }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(hierarchyRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
      expect(response.result.isError).toBe(false);
    });

    it('should validate task hierarchy parameters', async () => {
      const invalidHierarchyRequest = {
        jsonrpc: "2.0" as const,
        id: 25,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "createHierarchy",
            project: "TEST",
            tasks: [
              {
                summary: "Invalid task",
                type: "InvalidType", // Invalid type
                parent: "NonexistentParent" // Invalid parent reference
              }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidHierarchyRequest);
      
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32602); // Invalid params
    });

    it('should handle task dependencies', async () => {
      const dependencyRequest = {
        jsonrpc: "2.0" as const,
        id: 26,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "createHierarchy",
            project: "TEST",
            tasks: [
              {
                summary: "Setup database",
                type: "Task",
                priority: "High"
              },
              {
                summary: "Create user model",
                type: "Task",
                priority: "Normal",
                dependencies: ["Setup database"]
              },
              {
                summary: "Implement authentication",
                type: "Story",
                priority: "Normal",
                dependencies: ["Create user model"]
              }
            ]
          }
        }
      };

      const response = await protocolHandler.handleMessage(dependencyRequest);
      
      expect(response.result).toBeDefined();
      expect(response.result.content).toBeInstanceOf(Array);
      expect(response.result.isError).toBe(false);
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
      expect(inputSchema.properties.action.enum).toContain('get');
      expect(inputSchema.properties.action.enum).toContain('add');
      expect(inputSchema.properties.issueId).toBeDefined();
      expect(inputSchema.properties.text).toBeDefined();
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
      expect(response.result.isError).toBe(false);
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
      expect(response.result.isError).toBe(false);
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
      
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32602); // Invalid params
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
      expect(toolNames).toContain('manageIssues'); // Enhanced version
      expect(toolNames).toContain('updateIssue');

      // Project operations
      expect(toolNames).toContain('manageProjects'); // Consolidated version

      // Workflow operations
      expect(toolNames).toContain('changeIssueState');

      // Communication operations
      expect(toolNames).toContain('manageComments'); // Consolidated version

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