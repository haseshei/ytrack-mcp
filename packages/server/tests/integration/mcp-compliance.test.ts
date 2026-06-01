// Simplified MCP protocol compliance tests
import { describe, it, expect, beforeEach } from 'vitest';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';

describe('MCP Protocol Compliance Tests (Simplified)', () => {
  let protocolHandler: MCPProtocolHandler;

  beforeEach(() => {
    protocolHandler = new MCPProtocolHandler({
      toolRegistry: {
        getToolsObject,
        getMcpSchemas
      },
      logger: createLogger('MCPProtocol', LogLevel.ERROR) // Use ERROR level to reduce test noise
    });
  });

  describe('Basic MCP Operations', () => {
    it('should handle initialize request', async () => {
      const initRequest = {
        jsonrpc: "2.0" as const,
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          clientInfo: {
            name: "test-client",
            version: "1.0.0"
          }
        }
      };

      const response = await protocolHandler.handleMessage(initRequest);
      
      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(1);
      expect(response.result?.capabilities?.tools?.listChanged).toBe(true);
      expect(response.result?.protocolVersion).toBe("2025-06-18");
    });

    it('should handle tools/list request', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 2,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      
      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(2);
      expect(response.result?.tools).toBeInstanceOf(Array);
      expect(response.result.tools.length).toBeGreaterThan(0); // Has registered tools
    });

    it('should validate tool descriptors', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 3,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;

      for (const tool of tools) {
        // Required MCP fields
        expect(tool.name).toBeDefined();
        expect(typeof tool.name).toBe('string');
        expect(tool.description).toBeDefined();
        expect(typeof tool.description).toBe('string');
        expect(tool.inputSchema).toBeDefined();
        expect(typeof tool.inputSchema).toBe('object');
        
        // MCP annotations
        expect(tool.annotations).toBeDefined();
        
        // ChatGPT metadata
        expect(tool._meta).toBeDefined();
        expect(tool._meta["openai/toolInvocation/invoking"]).toBeDefined();
        expect(tool._meta["openai/toolInvocation/invoked"]).toBeDefined();
      }
    });

    it('should handle pagination in tools/list', async () => {
      const paginatedRequest = {
        jsonrpc: "2.0" as const,
        id: 4,
        method: "tools/list",
        params: {
          limit: 5,
          cursor: "0"
        }
      };

      const response = await protocolHandler.handleMessage(paginatedRequest);
      
      expect(response.result.tools).toHaveLength(5);
      expect(response.result.nextCursor).toBeDefined();
    });
  });

  describe('Tool Execution', () => {
    it('should execute getCurrentUser tool', async () => {
      // getCurrentUser is now action:'currentUser' on manageProjects
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 5,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: { action: "currentUser" }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);

      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(5);
      expect(response.result).toBeDefined();

      // Validate MCP response format
      expect(response.result.content).toBeInstanceOf(Array);
      expect(response.result.isError).toBeDefined();
      expect(typeof response.result.isError).toBe('boolean');
    });

    it('should validate content array types', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 6,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: { action: "list" }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;

      // Validate content array contains only valid MCP types
      const validTypes = ['text', 'image', 'audio', 'resource_link', 'resource'];
      
      for (const contentItem of toolResult.content) {
        expect(validTypes).toContain(contentItem.type);
        
        if (contentItem.type === 'text') {
          expect(contentItem.text).toBeDefined();
          expect(typeof contentItem.text).toBe('string');
        }
      }
    });

    it('should handle invalid tool calls', async () => {
      const invalidToolRequest = {
        jsonrpc: "2.0" as const,
        id: 7,
        method: "tools/call",
        params: {
          name: "nonExistentTool",
          arguments: {}
        }
      };

      const response = await protocolHandler.handleMessage(invalidToolRequest);
      
      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(7);
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32601); // Method not found
    });
  });

  describe('Consolidated Tools Validation', () => {
    it('should have all core tools registered', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 8,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const toolNames = response.result.tools.map((tool: any) => tool.name);

      // The 6 consolidated tools
      const expectedTools = [
        'manageIssues',   // replaces createIssue, getIssue, updateIssue, searchIssues, linkIssues, changeIssueState, getAttachments
        'bulkIssues',     // replaces bulkCreateIssues, bulkUpdateIssues, createIssuesWithHierarchy
        'manageProjects', // includes currentUser action
        'manageWorkItems',
        'manageComments',
        'manageArticles', // includes setParent/removeParent actions
      ];

      for (const tool of expectedTools) {
        expect(toolNames).toContain(tool);
      }
    });

    it('should support unified search parameters', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 9,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      // Search is the 'search' action on manageIssues
      const searchTool = response.result.tools.find((tool: any) => tool.name === 'manageIssues');

      expect(searchTool).toBeDefined();

      const inputSchema = searchTool.inputSchema;
      expect(inputSchema.properties.query).toBeDefined();
      expect(inputSchema.properties.project).toBeDefined();
      expect(inputSchema.properties.assignee).toBeDefined();
      expect(inputSchema.properties.state).toBeDefined();
      expect(inputSchema.properties.recent).toBeDefined();
      expect(inputSchema.properties.limit).toBeDefined();
    });

    it('should support action-based work items management', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 10,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const workItemsTool = response.result.tools.find((tool: any) => tool.name === 'manageWorkItems');
      
      expect(workItemsTool).toBeDefined();
      
      const inputSchema = workItemsTool.inputSchema;
      expect(inputSchema.properties.action).toBeDefined();
      expect(inputSchema.properties.issueId).toBeDefined();
      expect(inputSchema.properties.minutes).toBeDefined();
      expect(inputSchema.properties.description).toBeDefined();
    });
  });

  describe('Response Format Compliance', () => {
    it('should return proper MCP response structure', async () => {
      // getCurrentUser is now action:'currentUser' on manageProjects
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 11,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: { action: "currentUser" }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;

      // Validate exact MCP response structure
      expect(toolResult).toHaveProperty('content');
      expect(toolResult).toHaveProperty('isError');
      expect(toolResult.content).toBeInstanceOf(Array);
      expect(typeof toolResult.isError).toBe('boolean');
    });

    it('should separate structured content from human text', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 12,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: { action: "list" }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;

      // Should have human-readable text
      const textItems = toolResult.content.filter((item: any) => item.type === 'text');
      expect(textItems.length).toBeGreaterThan(0);

      // Should have structured content for model processing
      if (toolResult.structuredContent) {
        expect(typeof toolResult.structuredContent).toBe('object');
      }
    });
  });
});