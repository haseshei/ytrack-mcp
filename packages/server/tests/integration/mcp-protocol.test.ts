// Integration tests for MCP protocol compliance
import { describe, it, expect, beforeEach } from 'vitest';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';

describe('MCP Protocol Compliance Tests', () => {
  let protocolHandler: MCPProtocolHandler;

  beforeEach(() => {
    protocolHandler = new MCPProtocolHandler();
  });

  describe('MCP Capabilities Declaration', () => {
    it('should declare tools capability with listChanged support', async () => {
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
      expect(response.result?.serverInfo?.name).toBe("youtrack-mcp");
    });

    it('should handle capabilities/list request', async () => {
      const capabilitiesRequest = {
        jsonrpc: "2.0" as const,
        id: 2,
        method: "capabilities/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(capabilitiesRequest);
      
      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(2);
      expect(response.result?.capabilities?.tools?.listChanged).toBe(true);
    });
  });

  describe('Tools/List JSON-RPC 2.0 Format', () => {
    it('should return properly formatted tools/list response', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 3,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      
      // Validate JSON-RPC 2.0 format
      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(3);
      expect(response.result).toBeDefined();
      expect(response.result.tools).toBeInstanceOf(Array);
      
      // Validate tool count (should have registered tools)
      expect(response.result.tools.length).toBeGreaterThan(0);
    });

    it('should include all required tool descriptor fields', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 4,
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
        expect(typeof tool.annotations).toBe('object');
        
        // ChatGPT metadata in _meta field
        expect(tool._meta).toBeDefined();
        expect(tool._meta["openai/toolInvocation/invoking"]).toBeDefined();
        expect(tool._meta["openai/toolInvocation/invoked"]).toBeDefined();
      }
    });

    it('should support pagination with nextCursor', async () => {
      const paginatedRequest = {
        jsonrpc: "2.0" as const,
        id: 5,
        method: "tools/list",
        params: {
          limit: 5,
          cursor: "0"
        }
      };

      const response = await protocolHandler.handleMessage(paginatedRequest);
      
      expect(response.result.tools).toHaveLength(5);
      expect(response.result.nextCursor).toBeDefined();
      
      // Test next page
      const nextPageRequest = {
        jsonrpc: "2.0" as const,
        id: 6,
        method: "tools/list",
        params: {
          limit: 5,
          cursor: response.result.nextCursor
        }
      };

      const nextResponse = await protocolHandler.handleMessage(nextPageRequest);
      expect(nextResponse.result.tools.length).toBeGreaterThan(0);
    });

    it('should validate consolidated tool names', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 7,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const toolNames = response.result.tools.map((tool: any) => tool.name);

      const expectedTools = [
        'searchIssues', 'getIssue', 'createIssue', 'createTaskHierarchy', 'updateIssue', 'bulkUpdateIssues',
        'manageProjects', 'changeIssueState', 'manageWorkItems',
        'manageComments', 'getAttachments', 'getCurrentUser'
      ];

      // Check that all expected tools are present
      for (const tool of expectedTools) {
        expect(toolNames).toContain(tool);
      }
    });
  });

  describe('Tool Response Format Compliance', () => {
    it('should handle tools/call with proper MCP response format', async () => {
      // First get available tools
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 8,
        method: "tools/list",
        params: {}
      };

      const toolsResponse = await protocolHandler.handleMessage(toolsListRequest);
      const tools = toolsResponse.result.tools;
      
      // Find a simple tool to test (getCurrentUser)
      const getCurrentUserTool = tools.find((tool: any) => tool.name === 'getCurrentUser');
      expect(getCurrentUserTool).toBeDefined();

      // Call the tool
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 9,
        method: "tools/call",
        params: {
          name: "getCurrentUser",
          arguments: {}
        }
      };

      const callResponse = await protocolHandler.handleMessage(toolCallRequest);
      
      // Validate MCP response format
      expect(callResponse.jsonrpc).toBe("2.0");
      expect(callResponse.id).toBe(9);
      expect(callResponse.result).toBeDefined();
      
      // Validate tool response structure
      const toolResult = callResponse.result;
      expect(toolResult.content).toBeInstanceOf(Array);
      expect(toolResult.isError).toBeDefined();
      expect(typeof toolResult.isError).toBe('boolean');
      
      // Validate content array contains only valid MCP types
      for (const contentItem of toolResult.content) {
        expect(['text', 'image', 'audio', 'resource_link', 'resource']).toContain(contentItem.type);
        
        if (contentItem.type === 'text') {
          expect(contentItem.text).toBeDefined();
          expect(typeof contentItem.text).toBe('string');
        }
      }
      
      // Validate structured content separation
      if (toolResult.structuredContent) {
        expect(typeof toolResult.structuredContent).toBe('object');
      }
    });

    it('should validate content array type restrictions', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 10,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: { action: "list" }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;
      
      // Ensure content array only contains valid MCP types
      for (const contentItem of toolResult.content) {
        expect(contentItem.type).toMatch(/^(text|image|audio|resource_link|resource)$/);
        
        // Ensure no raw JSON objects in content array
        expect(contentItem).not.toHaveProperty('projects');
        expect(contentItem).not.toHaveProperty('data');
        expect(contentItem).not.toHaveProperty('results');
      }
      
      // JSON data should be in structuredContent
      if (toolResult.structuredContent) {
        expect(typeof toolResult.structuredContent).toBe('object');
      }
    });

    it('should handle error responses with proper MCP format', async () => {
      const invalidToolRequest = {
        jsonrpc: "2.0" as const,
        id: 11,
        method: "tools/call",
        params: {
          name: "nonExistentTool",
          arguments: {}
        }
      };

      const response = await protocolHandler.handleMessage(invalidToolRequest);
      
      // Should return JSON-RPC error response
      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(11);
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32601); // Method not found
      expect(response.error.message).toBeDefined();
    });
  });

  describe('Structured Content vs Content Separation', () => {
    it('should properly separate human-readable text from structured data', async () => {
      const searchRequest = {
        jsonrpc: "2.0" as const,
        id: 12,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            limit: 5
          }
        }
      };

      const response = await protocolHandler.handleMessage(searchRequest);
      const toolResult = response.result;
      
      // Content array should contain human-readable text
      expect(toolResult.content).toBeInstanceOf(Array);
      expect(toolResult.content.length).toBeGreaterThan(0);
      
      const textContent = toolResult.content.find((item: any) => item.type === 'text');
      expect(textContent).toBeDefined();
      expect(textContent.text).toBeDefined();
      expect(typeof textContent.text).toBe('string');
      
      // Structured content should contain machine-readable data
      if (toolResult.structuredContent) {
        expect(typeof toolResult.structuredContent).toBe('object');
        // Should contain actual data structures
        expect(toolResult.structuredContent.issues || toolResult.structuredContent.data).toBeDefined();
      }
    });

    it('should validate _meta field separation', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 13,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;
      
      for (const tool of tools) {
        // _meta should contain component-only data
        expect(tool._meta).toBeDefined();
        expect(typeof tool._meta).toBe('object');
        
        // OpenAI-specific fields should be in _meta
        expect(tool._meta["openai/toolInvocation/invoking"]).toBeDefined();
        expect(tool._meta["openai/toolInvocation/invoked"]).toBeDefined();
        
        // MCP fields should be at root level
        expect(tool.name).toBeDefined();
        expect(tool.description).toBeDefined();
        expect(tool.inputSchema).toBeDefined();
      }
    });
  });

  describe('Parameter Validation', () => {
    it('should validate tool parameters against input schema', async () => {
      const invalidParamsRequest = {
        jsonrpc: "2.0" as const,
        id: 14,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            limit: "invalid" // Should be number
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidParamsRequest);
      
      // Should return error for invalid parameters
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32602); // Invalid params
    });

    it('should accept valid parameters', async () => {
      const validParamsRequest = {
        jsonrpc: "2.0" as const,
        id: 15,
        method: "tools/call",
        params: {
          name: "searchIssues",
          arguments: {
            limit: 10,
            project: "TEST"
          }
        }
      };

      const response = await protocolHandler.handleMessage(validParamsRequest);
      
      // Should succeed with valid parameters
      expect(response.result).toBeDefined();
      expect(response.error).toBeUndefined();
    });
  });
});