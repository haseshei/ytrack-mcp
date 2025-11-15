/**
 * Unit tests for MCP Protocol Handler with mocked dependencies
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MCPProtocolHandler, type ToolRegistry } from '../../src/transport/mcp-protocol.js';
import { createLogger, LogLevel } from '../../src/logging/index.js';
import { JSONRPC_ERRORS } from '../../src/config/index.js';

describe('MCPProtocolHandler', () => {
  let mockToolRegistry: ToolRegistry;
  let logger: any;
  let consoleErrorSpy: any;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    
    // Create mock tool registry
    mockToolRegistry = {
      getToolsObject: vi.fn().mockReturnValue({
        testTool: {
          input: { parse: (args: any) => args },
          handler: async (params: any) => ({ 
            content: [{ type: 'text', text: 'success' }],
            isError: false
          })
        },
        anotherTool: {
          input: { parse: (args: any) => args },
          handler: async (params: any) => ({ 
            content: [{ type: 'text', text: 'another' }],
            isError: false
          })
        },
      }),
      getMcpSchemas: vi.fn().mockReturnValue({
        testTool: {
          name: 'testTool',
          description: 'A test tool',
          inputSchema: {
            type: 'object',
            properties: {
              param1: { type: 'string' },
            },
          },
          _meta: {
            title: 'Test Tool',
          },
          annotations: {
            audience: ['user'],
          },
        },
        anotherTool: {
          name: 'anotherTool',
          description: 'Another test tool',
          inputSchema: {
            type: 'object',
            properties: {},
          },
          _meta: {
            title: 'Another Tool',
          },
          annotations: {
            audience: ['user'],
          },
        },
      }),
    };

    logger = createLogger('TestProtocolHandler', LogLevel.ERROR);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe('Constructor', () => {
    it('should initialize with injected dependencies', () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      expect(handler).toBeDefined();
      expect(mockToolRegistry.getToolsObject).toHaveBeenCalled();
      expect(mockToolRegistry.getMcpSchemas).toHaveBeenCalled();
    });

    it('should use injected logger', () => {
      const mockLogger = {
        info: vi.fn(),
        debug: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
      };

      new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger: mockLogger,
      });

      expect(mockLogger.info).toHaveBeenCalledWith('MCP Protocol Handler initialized');
    });
  });

  describe('handleMessage', () => {
    it('should handle valid initialize request', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: {
            name: 'test-client',
            version: '1.0.0',
          },
        },
      };

      const response = await handler.handleMessage(message);

      expect(response.jsonrpc).toBe('2.0');
      expect(response.id).toBe(1);
      expect(response.result).toBeDefined();
      expect(response.result.protocolVersion).toBe('2025-06-18');
      expect(response.result.serverInfo).toBeDefined();
    });

    it('should handle tools/list request', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      };

      const response = await handler.handleMessage(message);

      expect(response.jsonrpc).toBe('2.0');
      expect(response.id).toBe(2);
      expect(response.result).toBeDefined();
      expect(response.result.tools).toBeDefined();
      expect(Array.isArray(response.result.tools)).toBe(true);
      expect(response.result.tools.length).toBe(2);
    });

    it('should handle tools/list with pagination', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/list',
        params: {
          cursor: '0',
          limit: 1,
        },
      };

      const response = await handler.handleMessage(message);

      expect(response.result.tools.length).toBe(1);
      expect(response.result.nextCursor).toBeDefined();
    });

    it('should handle capabilities/list request', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 4,
        method: 'capabilities/list',
        params: {},
      };

      const response = await handler.handleMessage(message);

      expect(response.result).toBeDefined();
      expect(response.result.capabilities).toBeDefined();
      expect(response.result.capabilities.tools).toBeDefined();
    });

    it('should handle tools/call request', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'testTool',
          arguments: {
            param1: 'value1',
          },
        },
      };

      const response = await handler.handleMessage(message);

      expect(response.result).toBeDefined();
      expect(response.result.content).toBeDefined();
    });

    it('should return error for invalid message format', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const response = await handler.handleMessage(null as any);

      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(JSONRPC_ERRORS.INVALID_REQUEST);
    });

    it('should return error for unknown method', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 6,
        method: 'unknown/method',
        params: {},
      };

      const response = await handler.handleMessage(message);

      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(JSONRPC_ERRORS.METHOD_NOT_FOUND);
    });

    it('should handle notification messages without id', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        method: 'notifications/initialized',
        params: {},
      };

      const response = await handler.handleMessage(message);

      // Notifications should not return a response
      expect(response.result).toBeNull();
    });

    it('should validate message structure', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const invalidMessage = {
        // Missing jsonrpc field
        id: 1,
        method: 'initialize',
      };

      const response = await handler.handleMessage(invalidMessage as any);

      expect(response.error).toBeDefined();
    });
  });

  describe('Notification Handling', () => {
    it('should register notification handlers', () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const notificationHandler = vi.fn();
      handler.onNotification(notificationHandler);

      handler.emitToolsListChanged();

      expect(notificationHandler).toHaveBeenCalled();
    });

    it('should call all registered notification handlers', () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const handler1 = vi.fn();
      const handler2 = vi.fn();
      
      handler.onNotification(handler1);
      handler.onNotification(handler2);

      handler.emitToolsListChanged();

      expect(handler1).toHaveBeenCalled();
      expect(handler2).toHaveBeenCalled();
    });
  });

  describe('Error Handling', () => {
    it('should handle tool execution errors gracefully', async () => {
      const errorToolRegistry: ToolRegistry = {
        getToolsObject: vi.fn().mockReturnValue({
          errorTool: {
            input: { parse: (args: any) => args },
            handler: async () => {
              throw new Error('Tool execution failed');
            }
          },
        }),
        getMcpSchemas: vi.fn().mockReturnValue({
          errorTool: {
            name: 'errorTool',
            description: 'A tool that throws errors',
            inputSchema: { type: 'object', properties: {} },
            _meta: { title: 'Error Tool' },
            annotations: { audience: ['user'] },
          },
        }),
      };

      const handler = new MCPProtocolHandler({
        toolRegistry: errorToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'errorTool',
          arguments: {},
        },
      };

      const response = await handler.handleMessage(message);

      expect(response.error).toBeDefined();
    });

    it('should handle missing tool gracefully', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 8,
        method: 'tools/call',
        params: {
          name: 'nonexistentTool',
          arguments: {},
        },
      };

      const response = await handler.handleMessage(message);

      expect(response.error).toBeDefined();
    });
  });

  describe('Null Safety', () => {
    it('should handle null message safely', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const response = await handler.handleMessage(null as any);

      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(JSONRPC_ERRORS.INVALID_REQUEST);
    });

    it('should handle undefined message safely', async () => {
      const handler = new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger,
      });

      const response = await handler.handleMessage(undefined as any);

      expect(response.error).toBeDefined();
    });

    it('should handle empty tools list safely', async () => {
      const emptyToolRegistry: ToolRegistry = {
        getToolsObject: vi.fn().mockReturnValue({}),
        getMcpSchemas: vi.fn().mockReturnValue({}),
      };

      const handler = new MCPProtocolHandler({
        toolRegistry: emptyToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/list',
        params: {},
      };

      const response = await handler.handleMessage(message);

      expect(response.result.tools).toEqual([]);
    });

    it('should handle tools with missing metadata safely', async () => {
      const incompleteToolRegistry: ToolRegistry = {
        getToolsObject: vi.fn().mockReturnValue({
          incompleteTool: {
            input: { parse: (args: any) => args },
            handler: async () => ({ 
              content: [{ type: 'text', text: 'ok' }],
              isError: false
            })
          },
        }),
        getMcpSchemas: vi.fn().mockReturnValue({
          incompleteTool: {
            name: 'incompleteTool',
            description: 'Tool with missing metadata',
            inputSchema: { type: 'object', properties: {} },
            // Missing _meta and annotations
          },
        }),
      };

      const handler = new MCPProtocolHandler({
        toolRegistry: incompleteToolRegistry,
        logger,
      });

      const message = {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/list',
        params: {},
      };

      const response = await handler.handleMessage(message);

      expect(response.result.tools).toBeDefined();
      expect(response.result.tools.length).toBe(1);
    });
  });

  describe('Dependency Injection', () => {
    it('should use injected tool registry', () => {
      const customToolRegistry: ToolRegistry = {
        getToolsObject: vi.fn().mockReturnValue({
          customTool: {
            input: { parse: (args: any) => args },
            handler: async () => ({ 
              content: [{ type: 'text', text: 'custom' }],
              isError: false
            })
          },
        }),
        getMcpSchemas: vi.fn().mockReturnValue({
          customTool: {
            name: 'customTool',
            description: 'Custom tool',
            inputSchema: { type: 'object', properties: {} },
            _meta: { title: 'Custom' },
            annotations: { audience: ['user'] },
          },
        }),
      };

      new MCPProtocolHandler({
        toolRegistry: customToolRegistry,
        logger,
      });

      expect(customToolRegistry.getToolsObject).toHaveBeenCalled();
      expect(customToolRegistry.getMcpSchemas).toHaveBeenCalled();
    });

    it('should allow different logger implementations', () => {
      const customLogger = {
        info: vi.fn(),
        debug: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
      };

      new MCPProtocolHandler({
        toolRegistry: mockToolRegistry,
        logger: customLogger,
      });

      expect(customLogger.info).toHaveBeenCalled();
    });
  });
});
