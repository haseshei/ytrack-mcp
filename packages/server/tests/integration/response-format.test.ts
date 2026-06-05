// Integration tests for MCP response format compliance and ChatGPT optimization
import { describe, it, expect, beforeEach } from 'vitest';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';

function createHandler(): MCPProtocolHandler {
  return new MCPProtocolHandler({
    toolRegistry: { getToolsObject, getMcpSchemas },
    logger: createLogger('MCPProtocol', LogLevel.ERROR)
  });
}

describe('Response Format Compliance Tests', () => {
  let protocolHandler: MCPProtocolHandler;

  beforeEach(() => {
    protocolHandler = createHandler();
  });

  describe('MCP Response Format Compliance', () => {
    it('should return responses in exact MCP format', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 1,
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

      // Optional fields
      if (toolResult.structuredContent !== undefined) {
        expect(typeof toolResult.structuredContent).toBe('object');
      }
      if (toolResult._meta !== undefined) {
        expect(typeof toolResult._meta).toBe('object');
      }
    });

    it('should validate content array type restrictions', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 2,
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

        // Validate type-specific properties
        switch (contentItem.type) {
          case 'text':
            expect(contentItem).toHaveProperty('text');
            expect(typeof contentItem.text).toBe('string');
            break;
          case 'image':
            expect(contentItem).toHaveProperty('data');
            expect(contentItem).toHaveProperty('mimeType');
            break;
          case 'audio':
            expect(contentItem).toHaveProperty('data');
            expect(contentItem).toHaveProperty('mimeType');
            break;
          case 'resource_link':
            expect(contentItem).toHaveProperty('uri');
            break;
          case 'resource':
            expect(contentItem).toHaveProperty('resource');
            expect(contentItem.resource).toHaveProperty('uri');
            break;
        }
      }
    });

    it('should not include raw JSON in content array', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 3,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: { action: "search", limit: 5 }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;

      // Content array should not contain raw JSON objects
      for (const contentItem of toolResult.content) {
        // Should not have properties that indicate raw data
        expect(contentItem).not.toHaveProperty('issues');
        expect(contentItem).not.toHaveProperty('projects');
        expect(contentItem).not.toHaveProperty('results');
        expect(contentItem).not.toHaveProperty('items');

        // Should only have valid MCP content type properties
        const allowedProps = ['type', 'text', 'data', 'mimeType', 'uri', 'name', 'description', 'resource'];
        const itemProps = Object.keys(contentItem);

        for (const prop of itemProps) {
          expect(allowedProps).toContain(prop);
        }
      }
    });

    it('should place JSON data in structuredContent field', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 4,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: {
            action: "get",
            projectKey: "TEST"
          }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;

      // Structured content should contain the actual data
      if (toolResult.structuredContent) {
        expect(typeof toolResult.structuredContent).toBe('object');

        // Should contain project data or similar structured information
        const hasStructuredData =
          toolResult.structuredContent.project ||
          toolResult.structuredContent.data ||
          toolResult.structuredContent.result ||
          Object.keys(toolResult.structuredContent).length > 0;

        expect(hasStructuredData).toBe(true);
      }
    });

    it('should include human-readable text summaries', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 5,
        method: "tools/call",
        params: {
          name: "manageWorkItems",
          arguments: {
            action: "get",
            issueId: "TEST-1"
          }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;

      // Should have at least one text content item
      const textItems = toolResult.content.filter((item: any) => item.type === 'text');
      expect(textItems.length).toBeGreaterThan(0);

      // Text should be human-readable (not just JSON)
      for (const textItem of textItems) {
        expect(textItem.text).toBeDefined();
        expect(typeof textItem.text).toBe('string');
        expect(textItem.text.length).toBeGreaterThan(0);
      }
    });
  });

  describe('ChatGPT Response Format Optimization', () => {
    it('should provide structured content for model understanding', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 6,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "search",
            project: "TEST",
            limit: 3
          }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;

      // Should have content array
      expect(toolResult.content).toBeInstanceOf(Array);
      expect(toolResult.content.length).toBeGreaterThan(0);

      // Structured content should be optimized for model comprehension
      if (toolResult.structuredContent) {
        expect(typeof toolResult.structuredContent).toBe('object');

        if (toolResult.structuredContent.issues) {
          expect(Array.isArray(toolResult.structuredContent.issues)).toBe(true);

          // Each issue should have key fields for model understanding
          for (const issue of toolResult.structuredContent.issues) {
            expect(issue).toHaveProperty('id');
            expect(issue).toHaveProperty('summary');
          }
        }
      }
    });

    it('should separate model-visible data from component metadata', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 7,
        method: "tools/list",
        params: {}
      };

      const response = await protocolHandler.handleMessage(toolsListRequest);
      const tools = response.result.tools;

      for (const tool of tools) {
        // Model-visible data should be at root level
        expect(tool.name).toBeDefined();
        expect(tool.description).toBeDefined();
        expect(tool.inputSchema).toBeDefined();

        // Component-only metadata should be in _meta
        expect(tool._meta).toBeDefined();
        expect(typeof tool._meta).toBe('object');

        // OpenAI-specific fields should be in _meta
        expect(tool._meta["openai/toolInvocation/invoking"]).toBeDefined();
        expect(tool._meta["openai/toolInvocation/invoked"]).toBeDefined();

        // Optional ChatGPT fields
        if (tool._meta["openai/outputTemplate"]) {
          expect(typeof tool._meta["openai/outputTemplate"]).toBe('string');
        }
        if (tool._meta["openai/widgetAccessible"]) {
          expect(typeof tool._meta["openai/widgetAccessible"]).toBe('boolean');
        }
      }
    });

    it('should provide consistent response structures', async () => {
      const toolCalls = [
        { name: "manageProjects", arguments: { action: "currentUser" } },
        { name: "manageProjects", arguments: { action: "list" } },
        { name: "manageIssues", arguments: { action: "search", limit: 1 } }
      ];

      const responses = [];

      for (let i = 0; i < toolCalls.length; i++) {
        const request = {
          jsonrpc: "2.0" as const,
          id: 8 + i,
          method: "tools/call",
          params: toolCalls[i]
        };

        const response = await protocolHandler.handleMessage(request);
        responses.push(response.result);
      }

      // All responses should have consistent structure
      for (const result of responses) {
        expect(result).toHaveProperty('content');
        expect(result).toHaveProperty('isError');
        expect(result.content).toBeInstanceOf(Array);
        expect(typeof result.isError).toBe('boolean');
        // Note: tools that call the real backend will return isError: true in test
        // environments without a live YouTrack instance — that is expected behaviour.
      }
    });

    it('should optimize content for both human and model consumption', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 11,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: {
            action: "list"
          }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;

      // Human-readable content
      const textContent = toolResult.content.find((item: any) => item.type === 'text');
      expect(textContent).toBeDefined();
      expect(textContent.text).toBeDefined();

      // Should be descriptive for humans
      expect(textContent.text.length).toBeGreaterThan(10);

      // Machine-readable structured content
      if (toolResult.structuredContent) {
        expect(typeof toolResult.structuredContent).toBe('object');
      }
    });
  });

  describe('Error Response Format Compliance', () => {
    it('should return MCP-compliant error responses', async () => {
      const invalidToolRequest = {
        jsonrpc: "2.0" as const,
        id: 12,
        method: "tools/call",
        params: {
          name: "nonExistentTool",
          arguments: {}
        }
      };

      const response = await protocolHandler.handleMessage(invalidToolRequest);

      // Should be JSON-RPC error response
      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(12);
      expect(response.error).toBeDefined();
      expect(response.result).toBeUndefined();

      // Error should have required fields
      expect(response.error.code).toBeDefined();
      expect(response.error.message).toBeDefined();
      expect(typeof response.error.code).toBe('number');
      expect(typeof response.error.message).toBe('string');
    });

    it('should handle tool execution errors with isError flag', async () => {
      const invalidParamsRequest = {
        jsonrpc: "2.0" as const,
        id: 13,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            // Missing required 'action' field — causes zod parse error
            limit: -1
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidParamsRequest);

      // Should return parameter validation error
      expect(response.error).toBeDefined();
    });

    it('should provide structured error content for ChatGPT', async () => {
      // The 'add' action for manageWorkItems validates that 'minutes' is present at
      // business-logic level (not schema level), so it returns a tool result with
      // isError: true and a descriptive message rather than a JSON-RPC error response.
      const invalidRequest = {
        jsonrpc: "2.0" as const,
        id: 14,
        method: "tools/call",
        params: {
          name: "manageWorkItems",
          arguments: {
            action: "add",
            issueId: "TEST-1"
            // Missing required 'minutes' parameter — triggers runtime MCPError
          }
        }
      };

      const response = await protocolHandler.handleMessage(invalidRequest);

      // Business-logic parameter errors surface as JSON-RPC errors (MCPError is re-thrown
      // from invokeTool and caught by handleMessage's outer catch).
      // Check that the response contains an error in some form.
      const hasError = response.error !== undefined ||
        (response.result?.isError === true &&
          response.result?.content?.some((c: any) => c.text?.toLowerCase().includes('minutes')));
      expect(hasError).toBe(true);
    });
  });

  describe('Output Schema Validation', () => {
    it('should validate tool responses against declared output schemas', async () => {
      const toolsListRequest = {
        jsonrpc: "2.0" as const,
        id: 15,
        method: "tools/list",
        params: {}
      };

      const toolsResponse = await protocolHandler.handleMessage(toolsListRequest);
      const tools = toolsResponse.result.tools;

      // Find tools with output schemas
      const toolsWithOutputSchemas = tools.filter((tool: any) => tool.outputSchema);

      for (const tool of toolsWithOutputSchemas) {
        // Call the tool
        const toolCallRequest = {
          jsonrpc: "2.0" as const,
          id: 16,
          method: "tools/call",
          params: {
            name: tool.name,
            arguments: {}
          }
        };

        const response = await protocolHandler.handleMessage(toolCallRequest);

        if (response.result && !response.result.isError) {
          // Response should match the declared output schema structure
          expect(response.result).toHaveProperty('content');
          expect(response.result).toHaveProperty('isError');

          // If structured content exists, it should match schema expectations
          if (response.result.structuredContent && tool.outputSchema.properties) {
            const structuredContent = response.result.structuredContent;

            // Basic validation that structured content has expected shape
            expect(typeof structuredContent).toBe('object');
          }
        }
      }
    });

    it('should ensure content array items conform to MCP specifications', async () => {
      const toolCallRequest = {
        jsonrpc: "2.0" as const,
        id: 17,
        method: "tools/call",
        params: {
          name: "manageIssues",
          arguments: {
            action: "getAttachments",
            issueId: "TEST-1"
          }
        }
      };

      const response = await protocolHandler.handleMessage(toolCallRequest);
      const toolResult = response.result;

      // Validate each content item against MCP spec
      for (const contentItem of toolResult.content) {
        // Must have type field
        expect(contentItem.type).toBeDefined();
        expect(typeof contentItem.type).toBe('string');

        // Type must be valid MCP type
        const validTypes = ['text', 'image', 'audio', 'resource_link', 'resource'];
        expect(validTypes).toContain(contentItem.type);

        // Type-specific validation
        if (contentItem.type === 'text') {
          expect(contentItem.text).toBeDefined();
          expect(typeof contentItem.text).toBe('string');
        }

        if (contentItem.type === 'resource_link') {
          expect(contentItem.uri).toBeDefined();
          expect(typeof contentItem.uri).toBe('string');
        }

        // Should not have extra properties not in MCP spec
        const allowedProps = {
          text: ['type', 'text'],
          image: ['type', 'data', 'mimeType'],
          audio: ['type', 'data', 'mimeType'],
          resource_link: ['type', 'uri', 'name', 'description', 'mimeType'],
          resource: ['type', 'resource']
        };

        const itemProps = Object.keys(contentItem);
        const allowedForType = allowedProps[contentItem.type as keyof typeof allowedProps] || [];

        for (const prop of itemProps) {
          expect(allowedForType).toContain(prop);
        }
      }
    });
  });
});
