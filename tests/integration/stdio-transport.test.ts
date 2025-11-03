// Integration tests for Stdio transport with Kiro integration patterns
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StdioTransport } from '../../src/transport/stdio-transport.js';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { TransportType, LogLevel } from '../../src/transport/interfaces.js';
import { Readable, Writable } from 'stream';

// Mock stdin/stdout for testing
class MockReadable extends Readable {
  private data: string[] = [];
  
  addData(data: string) {
    this.data.push(data);
    this.push(data);
  }
  
  endStream() {
    this.push(null);
  }
  
  _read() {
    // Required by Readable interface
  }
}

class MockWritable extends Writable {
  public written: string[] = [];
  
  _write(chunk: any, encoding: string, callback: Function) {
    this.written.push(chunk.toString());
    callback();
  }
}

describe('Stdio Transport Integration Tests', () => {
  let stdioTransport: StdioTransport;
  let protocolHandler: MCPProtocolHandler;
  let mockStdin: MockReadable;
  let mockStdout: MockWritable;
  let originalStdin: any;
  let originalStdout: any;

  beforeEach(() => {
    // Mock stdin/stdout
    mockStdin = new MockReadable();
    mockStdout = new MockWritable();
    
    originalStdin = process.stdin;
    originalStdout = process.stdout;
    
    // Replace with mocks
    (process as any).stdin = mockStdin;
    (process as any).stdout = mockStdout;
    
    protocolHandler = new MCPProtocolHandler();
    
    stdioTransport = new StdioTransport({
      name: 'test-stdio',
      type: TransportType.STDIO,
      encoding: 'utf8',
      bufferSize: 1024,
      timeout: 5000,
      logging: {
        enabled: false
      }
    });
    
    // Set up message handler
    stdioTransport.setMessageHandler(async (message) => {
      return await protocolHandler.handleMessage(message);
    });
  });

  afterEach(async () => {
    // Restore original stdin/stdout
    (process as any).stdin = originalStdin;
    (process as any).stdout = originalStdout;
    
    // Clean up transport
    if (stdioTransport.isRunning()) {
      await stdioTransport.stop();
    }
  });

  describe('Kiro Integration Patterns', () => {
    it('should handle JSON-RPC 2.0 messages over stdin/stdout', async () => {
      await stdioTransport.start();
      
      // Simulate Kiro sending initialize request
      const initMessage = {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          clientInfo: {
            name: "kiro",
            version: "1.0.0"
          }
        }
      };
      
      // Send message via stdin
      mockStdin.addData(JSON.stringify(initMessage) + '\n');
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Check stdout response
      expect(mockStdout.written.length).toBeGreaterThan(0);
      
      const response = JSON.parse(mockStdout.written[0]);
      expect(response.jsonrpc).toBe("2.0");
      expect(response.id).toBe(1);
      expect(response.result?.capabilities?.tools?.listChanged).toBe(true);
    });

    it('should handle multiple messages in sequence', async () => {
      await stdioTransport.start();
      
      // Send initialize
      const initMessage = {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          clientInfo: { name: "kiro", version: "1.0.0" }
        }
      };
      
      mockStdin.addData(JSON.stringify(initMessage) + '\n');
      
      // Send tools/list
      const toolsMessage = {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {}
      };
      
      mockStdin.addData(JSON.stringify(toolsMessage) + '\n');
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 200));
      
      // Should have two responses
      expect(mockStdout.written.length).toBe(2);
      
      const initResponse = JSON.parse(mockStdout.written[0]);
      const toolsResponse = JSON.parse(mockStdout.written[1]);
      
      expect(initResponse.id).toBe(1);
      expect(toolsResponse.id).toBe(2);
      expect(toolsResponse.result.tools).toHaveLength(12);
    });

    it('should handle notifications without sending responses', async () => {
      await stdioTransport.start();
      
      // Send notification (no id field)
      const notification = {
        jsonrpc: "2.0",
        method: "notifications/initialized",
        params: {}
      };
      
      mockStdin.addData(JSON.stringify(notification) + '\n');
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Should not send response for notifications
      expect(mockStdout.written.length).toBe(0);
    });

    it('should handle buffer overflow protection', async () => {
      // Create transport with small buffer
      const smallBufferTransport = new StdioTransport({
        name: 'small-buffer',
        type: TransportType.STDIO,
        encoding: 'utf8',
        bufferSize: 100, // Very small buffer
        timeout: 5000,
        logging: { enabled: false }
      });
      
      smallBufferTransport.setMessageHandler(async (message) => {
        return await protocolHandler.handleMessage(message);
      });
      
      await smallBufferTransport.start();
      
      // Send message larger than buffer
      const largeMessage = 'x'.repeat(200);
      mockStdin.addData(largeMessage);
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Should handle buffer overflow gracefully
      expect(smallBufferTransport.isRunning()).toBe(true);
      
      await smallBufferTransport.stop();
    });

    it('should respond within 2 seconds for IDE performance', async () => {
      await stdioTransport.start();
      
      const startTime = Date.now();
      
      const message = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {}
      };
      
      mockStdin.addData(JSON.stringify(message) + '\n');
      
      // Wait for response
      await new Promise(resolve => setTimeout(resolve, 100));
      
      const endTime = Date.now();
      const responseTime = endTime - startTime;
      
      expect(responseTime).toBeLessThan(2000);
      expect(mockStdout.written.length).toBeGreaterThan(0);
    });
  });

  describe('Connection Lifecycle', () => {
    it('should handle stdin end gracefully', async () => {
      await stdioTransport.start();
      expect(stdioTransport.isRunning()).toBe(true);
      
      // Simulate stdin end
      mockStdin.endStream();
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Transport should handle gracefully
      expect(stdioTransport.isRunning()).toBe(false);
    });

    it('should handle stdin errors', async () => {
      await stdioTransport.start();
      
      // Simulate stdin error
      mockStdin.emit('error', new Error('Test stdin error'));
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Should handle error gracefully
      expect(stdioTransport.isRunning()).toBe(true);
    });

    it('should handle process termination signals', async () => {
      const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('Process exit called');
      });
      
      await stdioTransport.start();
      
      // Simulate SIGINT
      expect(() => {
        process.emit('SIGINT', 'SIGINT');
      }).toThrow('Process exit called');
      
      exitSpy.mockRestore();
    });
  });

  describe('Message Processing', () => {
    it('should handle malformed JSON gracefully', async () => {
      await stdioTransport.start();
      
      // Send malformed JSON
      mockStdin.addData('{ invalid json }\n');
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Should send error response
      expect(mockStdout.written.length).toBeGreaterThan(0);
      
      const response = JSON.parse(mockStdout.written[0]);
      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32700); // Parse error
    });

    it('should handle empty lines and whitespace', async () => {
      await stdioTransport.start();
      
      // Send empty lines and whitespace
      mockStdin.addData('\n  \n\t\n');
      
      const validMessage = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {}
      };
      
      mockStdin.addData(JSON.stringify(validMessage) + '\n');
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Should only process valid message
      expect(mockStdout.written.length).toBe(1);
      
      const response = JSON.parse(mockStdout.written[0]);
      expect(response.id).toBe(1);
    });

    it('should handle partial messages across multiple data chunks', async () => {
      await stdioTransport.start();
      
      const message = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {}
      };
      
      const messageStr = JSON.stringify(message) + '\n';
      
      // Send message in chunks
      const chunk1 = messageStr.slice(0, 20);
      const chunk2 = messageStr.slice(20);
      
      mockStdin.addData(chunk1);
      await new Promise(resolve => setTimeout(resolve, 50));
      
      mockStdin.addData(chunk2);
      await new Promise(resolve => setTimeout(resolve, 50));
      
      // Should process complete message
      expect(mockStdout.written.length).toBe(1);
      
      const response = JSON.parse(mockStdout.written[0]);
      expect(response.id).toBe(1);
    });
  });

  describe('Error Handling', () => {
    it('should handle stdout write failures', async () => {
      // Mock stdout to fail writes
      const failingStdout = new MockWritable();
      failingStdout._write = (chunk, encoding, callback) => {
        callback(new Error('Write failed'));
      };
      
      (process as any).stdout = failingStdout;
      
      await stdioTransport.start();
      
      const message = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {}
      };
      
      mockStdin.addData(JSON.stringify(message) + '\n');
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Should handle write failure gracefully
      expect(stdioTransport.isRunning()).toBe(true);
    });

    it('should handle message handler errors', async () => {
      // Set up transport with failing message handler
      stdioTransport.setMessageHandler(async (message) => {
        throw new Error('Handler failed');
      });
      
      await stdioTransport.start();
      
      const message = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {}
      };
      
      mockStdin.addData(JSON.stringify(message) + '\n');
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Should send error response
      expect(mockStdout.written.length).toBeGreaterThan(0);
      
      const response = JSON.parse(mockStdout.written[0]);
      expect(response.error).toBeDefined();
    });
  });
});