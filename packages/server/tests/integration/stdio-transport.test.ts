// Integration tests for Stdio transport
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StdioTransport } from '../../src/transport/stdio-transport.js';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { TransportType } from '../../src/transport/interfaces.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';

// Total number of registered tools in the current consolidated registry
const TOOL_COUNT = 6;

function createHandler(): MCPProtocolHandler {
  return new MCPProtocolHandler({
    toolRegistry: { getToolsObject, getMcpSchemas },
    logger: createLogger('MCPProtocol', LogLevel.ERROR)
  });
}

function createTransport(protocolHandler: MCPProtocolHandler): StdioTransport {
  const transport = new StdioTransport(
    {
      type: TransportType.STDIO,
      encoding: 'utf8',
      bufferSize: 1024 * 1024,
      timeout: 5000,
      logging: { enabled: false }
    },
    {},
    createLogger('StdioTransport', LogLevel.ERROR)
  );

  transport.onMessage(async (message) => {
    return await protocolHandler.handleMessage(message);
  });

  return transport;
}

/**
 * Helper: feed a line of text directly into the transport's stdin data handler,
 * bypassing the need to replace process.stdin.  The transport serialises all
 * async processing through pendingProcessing, so we await that promise after
 * pushing data.
 */
async function feedLine(transport: StdioTransport, line: string): Promise<void> {
  (transport as any).handleStdinData(line + '\n');
  // Wait for the serialised async queue to drain
  await (transport as any).pendingProcessing;
}

describe('Stdio Transport Integration Tests', () => {
  let transport: StdioTransport;
  let protocolHandler: MCPProtocolHandler;
  let stdoutWriteSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    protocolHandler = createHandler();
    transport = createTransport(protocolHandler);

    // Spy on process.stdout.write to capture responses without replacing the stream
    stdoutWriteSpy = vi.spyOn(process.stdout, 'write').mockImplementation(
      (_chunk: any, _encodingOrCb?: any, _cb?: any) => {
        const cb = typeof _encodingOrCb === 'function' ? _encodingOrCb : _cb;
        if (cb) cb();
        return true;
      }
    );
  });

  afterEach(async () => {
    stdoutWriteSpy.mockRestore();
    if (transport.isRunning()) {
      await transport.stop();
    }
  });

  describe('Message Processing', () => {
    it('should handle JSON-RPC 2.0 initialize messages', async () => {
      await transport.start();

      const initMessage = {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          clientInfo: { name: "kiro", version: "1.0.0" }
        }
      };

      await feedLine(transport, JSON.stringify(initMessage));

      // stdout.write should have been called with the response
      expect(stdoutWriteSpy).toHaveBeenCalled();

      const writtenArg = stdoutWriteSpy.mock.calls[0][0] as string;
      const response = JSON.parse(writtenArg.trim());
      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(1);
      expect(response.result?.capabilities?.tools?.listChanged).toBe(true);
    });

    it('should handle tools/list messages', async () => {
      await transport.start();

      const toolsMessage = {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {}
      };

      await feedLine(transport, JSON.stringify(toolsMessage));

      expect(stdoutWriteSpy).toHaveBeenCalled();

      const writtenArg = stdoutWriteSpy.mock.calls[0][0] as string;
      const response = JSON.parse(writtenArg.trim());
      expect(response.id).toBe(2);
      expect(response.result.tools).toHaveLength(TOOL_COUNT);
    });

    it('should handle multiple messages in sequence', async () => {
      await transport.start();

      const initMessage = {
        jsonrpc: "2.0", id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", clientInfo: { name: "kiro", version: "1.0.0" } }
      };

      const toolsMessage = {
        jsonrpc: "2.0", id: 2,
        method: "tools/list",
        params: {}
      };

      await feedLine(transport, JSON.stringify(initMessage));
      await feedLine(transport, JSON.stringify(toolsMessage));

      // Should have two responses
      expect(stdoutWriteSpy).toHaveBeenCalledTimes(2);

      const initResponse = JSON.parse((stdoutWriteSpy.mock.calls[0][0] as string).trim());
      const toolsResponse = JSON.parse((stdoutWriteSpy.mock.calls[1][0] as string).trim());

      expect(initResponse.id).toBe(1);
      expect(toolsResponse.id).toBe(2);
      expect(toolsResponse.result.tools).toHaveLength(TOOL_COUNT);
    });

    it('should handle notifications without sending responses', async () => {
      await transport.start();

      const notification = {
        jsonrpc: "2.0",
        method: "notifications/initialized",
        params: {}
      };

      await feedLine(transport, JSON.stringify(notification));

      // No response should be written to stdout for a notification
      expect(stdoutWriteSpy).not.toHaveBeenCalled();
    });

    it('should handle malformed JSON gracefully', async () => {
      await transport.start();

      await feedLine(transport, '{ invalid json }');

      // Should send an error response
      expect(stdoutWriteSpy).toHaveBeenCalled();

      const writtenArg = stdoutWriteSpy.mock.calls[0][0] as string;
      const response = JSON.parse(writtenArg.trim());
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32700); // Parse error
    });

    it('should handle empty lines and whitespace without writing responses', async () => {
      await transport.start();

      // Feed whitespace-only lines
      (transport as any).handleStdinData('\n  \n\t\n');
      await (transport as any).pendingProcessing;

      expect(stdoutWriteSpy).not.toHaveBeenCalled();
    });

    it('should handle partial messages across multiple data chunks', async () => {
      await transport.start();

      const message = {
        jsonrpc: "2.0", id: 1,
        method: "tools/list",
        params: {}
      };
      const messageStr = JSON.stringify(message) + '\n';

      // Send message in two chunks without the newline in the first chunk
      const chunk1 = messageStr.slice(0, 20);
      const chunk2 = messageStr.slice(20);

      (transport as any).handleStdinData(chunk1);
      await (transport as any).pendingProcessing;

      // No response yet — message is not complete
      expect(stdoutWriteSpy).not.toHaveBeenCalled();

      (transport as any).handleStdinData(chunk2);
      await (transport as any).pendingProcessing;

      // Now the complete message should have been processed
      expect(stdoutWriteSpy).toHaveBeenCalledTimes(1);

      const writtenArg = stdoutWriteSpy.mock.calls[0][0] as string;
      const response = JSON.parse(writtenArg.trim());
      expect(response.id).toBe(1);
    });

    it('should handle message handler errors gracefully without crashing', async () => {
      // When the message handler throws, BaseTransport.handleMessage catches the error
      // via handleError() (which just logs it) rather than sending an error response back
      // over stdout.  The transport must remain running regardless.
      transport.onMessage(async (_message) => {
        throw new Error('Handler failed');
      });

      await transport.start();

      const message = {
        jsonrpc: "2.0", id: 1,
        method: "tools/list",
        params: {}
      };

      await feedLine(transport, JSON.stringify(message));

      // Transport must remain running after a handler error
      expect(transport.isRunning()).toBe(true);
    });
  });

  describe('Connection Lifecycle', () => {
    it('should report running state after start', async () => {
      expect(transport.isRunning()).toBe(false);
      await transport.start();
      expect(transport.isRunning()).toBe(true);
    });

    it('should report stopped state after stop', async () => {
      await transport.start();
      expect(transport.isRunning()).toBe(true);

      await transport.stop();
      expect(transport.isRunning()).toBe(false);
    });

    it('should not start twice', async () => {
      await transport.start();

      await expect(transport.start()).rejects.toThrow('already running');
    });

    it('should handle stdin end gracefully', async () => {
      // Mock process.exit so the test doesn't actually exit
      const exitSpy = vi.spyOn(process, 'exit').mockImplementation((_code?: any) => {
        return undefined as never;
      });

      await transport.start();
      expect(transport.isRunning()).toBe(true);

      // Simulate stdin 'end' event via the internal handler
      (transport as any).handleStdinEnd();

      // Wait a bit for the async stop to complete
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(transport.isRunning()).toBe(false);

      exitSpy.mockRestore();
    });

    it('should handle stdin errors without crashing', async () => {
      await transport.start();

      // Simulate a stdin error via the internal handler
      (transport as any).handleStdinError(new Error('Test stdin error'));

      // Transport should still be running (errors are logged but don't stop the transport)
      expect(transport.isRunning()).toBe(true);
    });

    it('should handle process termination signals', async () => {
      const exitSpy = vi.spyOn(process, 'exit').mockImplementation((_code?: any) => {
        return undefined as never;
      });

      await transport.start();

      // Simulate SIGINT by calling the internal handler
      (transport as any).handleTermination();

      // Wait for the async stop
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(transport.isRunning()).toBe(false);

      exitSpy.mockRestore();
    });
  });

  describe('Buffer Overflow Protection', () => {
    it('should handle buffer overflow gracefully', async () => {
      const smallBufferTransport = new StdioTransport(
        {
          type: TransportType.STDIO,
          encoding: 'utf8',
          bufferSize: 100, // Very small buffer
          timeout: 5000,
          logging: { enabled: false }
        },
        {},
        createLogger('StdioTransport', LogLevel.ERROR)
      );

      smallBufferTransport.onMessage(async (message) => {
        return await protocolHandler.handleMessage(message);
      });

      await smallBufferTransport.start();

      // Send data larger than the buffer limit (no newline, so it accumulates)
      (smallBufferTransport as any).handleStdinData('x'.repeat(200));
      await (smallBufferTransport as any).pendingProcessing;

      // Transport should handle overflow gracefully and remain running
      expect(smallBufferTransport.isRunning()).toBe(true);

      await smallBufferTransport.stop();
    });
  });

  describe('Performance', () => {
    it('should respond within 2 seconds for IDE performance', async () => {
      await transport.start();

      const startTime = Date.now();

      const message = {
        jsonrpc: "2.0", id: 1,
        method: "tools/list",
        params: {}
      };

      await feedLine(transport, JSON.stringify(message));

      const responseTime = Date.now() - startTime;

      expect(responseTime).toBeLessThan(2000);
      expect(stdoutWriteSpy).toHaveBeenCalled();
    });
  });
});
