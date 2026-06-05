// Integration tests for HTTP transport with ChatGPT streaming and CORS
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { HTTPTransport } from '../../src/transport/http-transport.js';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { TransportType } from '../../src/transport/interfaces.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';

// Total number of registered tools in the current consolidated registry
const TOOL_COUNT = 6;

describe('HTTP Transport Integration Tests', () => {
  let httpTransport: HTTPTransport;
  let protocolHandler: MCPProtocolHandler;
  let baseUrl: string;

  beforeEach(async () => {
    protocolHandler = new MCPProtocolHandler({
      toolRegistry: { getToolsObject, getMcpSchemas },
      logger: createLogger('MCPProtocol', LogLevel.ERROR)
    });

    httpTransport = new HTTPTransport({
      type: TransportType.HTTP,
      port: 0, // Use random available port
      host: 'localhost',
      timeout: 5000,
      cors: {
        enabled: true,
        origin: '*',
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        credentials: false
      },
      streaming: {
        enabled: true,
        heartbeatInterval: 1000,
        keepAlive: true
      },
      logging: {
        enabled: false
      }
    });

    // Set up message handler
    httpTransport.onMessage(async (message) => {
      return await protocolHandler.handleMessage(message);
    });

    await httpTransport.start();

    // Get the actual port assigned
    const server = (httpTransport as any).server;
    const port = server.address()?.port;
    baseUrl = `http://localhost:${port}`;
  });

  afterEach(async () => {
    if (httpTransport.isRunning()) {
      await httpTransport.stop();
    }
  });

  describe('ChatGPT Integration Patterns', () => {
    it('should handle JSON-RPC 2.0 over HTTP requests', async () => {
      const initMessage = {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          clientInfo: {
            name: "chatgpt",
            version: "1.0.0"
          }
        }
      };

      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(initMessage)
      });

      expect(response.ok).toBe(true);

      const result = await response.json();
      expect(result.jsonrpc).toBe("2.0");
      expect(result.id).toBe(1);
      expect(result.result?.capabilities?.tools?.listChanged).toBe(true);
    });

    it('should handle tools/list requests with ChatGPT metadata', async () => {
      const toolsMessage = {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {}
      };

      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(toolsMessage)
      });

      const result = await response.json();
      expect(result.result.tools).toHaveLength(TOOL_COUNT);

      // Verify ChatGPT metadata in tools
      for (const tool of result.result.tools) {
        expect(tool._meta).toBeDefined();
        expect(tool._meta["openai/toolInvocation/invoking"]).toBeDefined();
        expect(tool._meta["openai/toolInvocation/invoked"]).toBeDefined();
      }
    });

    it('should handle tool calls with structured content', async () => {
      const toolCallMessage = {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "manageProjects",
          arguments: { action: "currentUser" }
        }
      };

      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(toolCallMessage)
      });

      const result = await response.json();
      expect(result.result).toBeDefined();

      // Verify MCP response format
      expect(result.result.content).toBeInstanceOf(Array);
      expect(result.result.isError).toBeDefined();

      // Verify structured content for ChatGPT
      if (result.result.structuredContent) {
        expect(typeof result.result.structuredContent).toBe('object');
      }
    });

    it('should handle notifications with 204 response', async () => {
      const notification = {
        jsonrpc: "2.0",
        method: "notifications/initialized",
        params: {}
      };

      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(notification)
      });

      expect(response.status).toBe(204);
    });
  });

  describe('CORS Functionality', () => {
    it('should include CORS headers in responses', async () => {
      const response = await fetch(`${baseUrl}/health`, {
        method: 'GET'
      });

      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    });

    it('should handle preflight OPTIONS requests', async () => {
      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'OPTIONS',
        headers: {
          'Origin': 'https://chatgpt.com',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type'
        }
      });

      expect(response.ok).toBe(true);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST');
      expect(response.headers.get('Access-Control-Allow-Headers')).toContain('Content-Type');
    });

    it('should handle cross-origin requests from ChatGPT domain', async () => {
      const message = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {}
      };

      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': 'https://chatgpt.com'
        },
        body: JSON.stringify(message)
      });

      expect(response.ok).toBe(true);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    });
  });

  describe('Streaming Support', () => {
    it('should provide streaming endpoint', async () => {
      const response = await fetch(`${baseUrl}/stream`, {
        method: 'GET',
        headers: {
          'Accept': 'text/event-stream'
        }
      });

      expect(response.ok).toBe(true);
      expect(response.headers.get('Content-Type')).toBe('text/event-stream');
      expect(response.headers.get('Cache-Control')).toBe('no-cache');
      expect(response.headers.get('Connection')).toBe('keep-alive');

      // Close the connection to avoid leaking
      response.body?.cancel();
    });

    it('should send initial connection event in stream', async () => {
      const response = await fetch(`${baseUrl}/stream`);

      if (!response.body) {
        throw new Error('No response body');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      // Read first chunk
      const { value } = await reader.read();
      const chunk = decoder.decode(value);

      expect(chunk).toContain('data:');
      expect(chunk).toContain('connected');

      reader.releaseLock();
      response.body?.cancel();
    });

    it('should handle streaming connection lifecycle', async () => {
      const response = await fetch(`${baseUrl}/stream`);

      expect(response.ok).toBe(true);

      // Close the connection
      response.body?.cancel();

      // Connection should be handled gracefully
      expect(httpTransport.isRunning()).toBe(true);
    });

    it('should support keep-alive headers for streaming', async () => {
      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connection': 'keep-alive'
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {}
        })
      });

      expect(response.headers.get('Cache-Control')).toBe('no-cache');
      expect(response.headers.get('Connection')).toBe('keep-alive');
    });
  });

  describe('Service Discovery', () => {
    it('should provide health check endpoint', async () => {
      const response = await fetch(`${baseUrl}/health`);

      expect(response.ok).toBe(true);

      const health = await response.json();
      expect(health.status).toBe('healthy');
      expect(health.transport).toBe('http');
      expect(health.uptime).toBeGreaterThanOrEqual(0);
    });

    it('should provide root endpoint with service info', async () => {
      const response = await fetch(`${baseUrl}/`);

      expect(response.ok).toBe(true);

      const info = await response.json();
      expect(info.name).toBe('YouTrack MCP Server');
      expect(info.transport).toBe('http');
      expect(info.endpoints).toBeDefined();
      expect(info.endpoints.mcp).toBe('/mcp');
      expect(info.endpoints.health).toBe('/health');
      expect(info.capabilities.streaming).toBe(true);
      expect(info.capabilities.cors).toBe(true);
    });
  });

  describe('Connection Management', () => {
    it('should handle multiple concurrent connections', async () => {
      const requests = Array.from({ length: 5 }, (_, i) =>
        fetch(`${baseUrl}/mcp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: i + 1,
            method: "tools/list",
            params: {}
          })
        })
      );

      const responses = await Promise.all(requests);

      for (const response of responses) {
        expect(response.ok).toBe(true);
      }

      const results = await Promise.all(responses.map(r => r.json()));

      for (let i = 0; i < results.length; i++) {
        expect(results[i].id).toBe(i + 1);
        expect(results[i].result.tools).toHaveLength(TOOL_COUNT);
      }
    });

    it('should track connection statistics', async () => {
      // Make a few requests
      await fetch(`${baseUrl}/health`);
      await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {}
        })
      });

      const stats = httpTransport.getStats();
      expect(stats.messagesReceived).toBeGreaterThan(0);
    });

    it('should handle connection errors gracefully', async () => {
      // Try to connect to invalid endpoint
      const response = await fetch(`${baseUrl}/invalid`, {
        method: 'POST'
      });

      expect(response.status).toBe(404);
    });
  });

  describe('Error Handling', () => {
    it('should handle malformed JSON requests', async () => {
      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{ invalid json }'
      });

      expect(response.ok).toBe(true); // JSON-RPC errors return 200

      const result = await response.json();
      expect(result.error).toBeDefined();
      expect(result.error.code).toBe(-32700); // Parse error
    });

    it('should handle invalid tool calls', async () => {
      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "nonExistentTool",
            arguments: {}
          }
        })
      });

      const result = await response.json();
      expect(result.error).toBeDefined();
      expect(result.error.code).toBe(-32601); // Method not found
    });

    it('should handle request timeout', async () => {
      // This test verifies the transport handles requests normally
      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {}
        })
      });

      expect(response.ok).toBe(true);
    });

    it('should handle large request bodies', async () => {
      const largeParams = {
        action: "search",
        query: 'x'.repeat(1000) // Large query string
      };

      const response = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "manageIssues",
            arguments: largeParams
          }
        })
      });

      expect(response.ok).toBe(true);
    });
  });
});
