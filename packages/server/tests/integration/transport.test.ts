// Integration tests for multi-transport functionality
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TransportManager } from '../../src/transport/transport-manager.js';
import { StdioTransport } from '../../src/transport/stdio-transport.js';
import { HTTPTransport } from '../../src/transport/http-transport.js';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { TransportType } from '../../src/transport/interfaces.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';

function createHandler(): MCPProtocolHandler {
  return new MCPProtocolHandler({
    toolRegistry: { getToolsObject, getMcpSchemas },
    logger: createLogger('MCPProtocol', LogLevel.ERROR)
  });
}

describe('Multi-Transport Integration Tests', () => {
  let transportManager: TransportManager;
  let httpTransport: HTTPTransport;
  let protocolHandler: MCPProtocolHandler;

  beforeEach(() => {
    transportManager = new TransportManager();
    protocolHandler = createHandler();

    httpTransport = new HTTPTransport({
      type: TransportType.HTTP,
      port: 0, // Use random available port
      host: 'localhost',
      timeout: 5000,
      cors: {
        enabled: true,
        origin: '*'
      },
      streaming: {
        enabled: true,
        heartbeatInterval: 1000
      },
      logging: {
        enabled: false
      }
    });
  });

  afterEach(async () => {
    // Clean up transports
    await transportManager.stopAll();
  });

  describe('Transport Manager', () => {
    it('should register multiple transports', () => {
      // StdioTransport.name is always 'stdio', HTTPTransport.name is always 'http'
      const stdio1 = new StdioTransport({
        type: TransportType.STDIO,
        encoding: 'utf8',
        bufferSize: 1024,
        timeout: 5000,
        logging: { enabled: false }
      });

      transportManager.registerTransport(stdio1);
      transportManager.registerTransport(httpTransport);

      const allTransports = transportManager.getAllTransports();
      expect(allTransports).toHaveLength(2);
      expect(allTransports.map(t => t.name)).toContain('stdio');
      expect(allTransports.map(t => t.name)).toContain('http');
    });

    it('should prevent duplicate transport registration', () => {
      transportManager.registerTransport(httpTransport);

      // Create another HTTPTransport — it will also have name 'http'
      const anotherHttp = new HTTPTransport({
        type: TransportType.HTTP,
        port: 0,
        timeout: 5000,
        logging: { enabled: false }
      });

      expect(() => {
        transportManager.registerTransport(anotherHttp);
      }).toThrow("Transport with name 'http' is already registered");
    });

    it('should start and stop all transports', async () => {
      transportManager.registerTransport(httpTransport);

      // Set up message handler before starting
      httpTransport.onMessage(async (message) => {
        return await protocolHandler.handleMessage(message);
      });

      await transportManager.startAll();

      const activeTransports = transportManager.getActiveTransports();
      expect(activeTransports).toContain('http');

      await transportManager.stopAll();

      const activeAfterStop = transportManager.getActiveTransports();
      expect(activeAfterStop).toHaveLength(0);
    });

    it('should handle transport startup failures gracefully', async () => {
      // Create a transport that will fail to start (invalid port)
      const failingTransport = new HTTPTransport({
        type: TransportType.HTTP,
        port: -1, // Invalid port
        timeout: 1000,
        logging: { enabled: false }
      });

      const goodTransport = new HTTPTransport({
        type: TransportType.HTTP,
        port: 0, // Valid random port
        timeout: 5000,
        logging: { enabled: false }
      });

      // Register failing one under a different name by making a second manager
      // Since both will get name 'http', we use separate managers
      const failManager = new TransportManager();
      failManager.registerTransport(failingTransport);

      // Should not throw even if transport fails to start
      await failManager.startAll();

      const activeTransports = failManager.getActiveTransports();
      expect(activeTransports).not.toContain('http');

      // Clean up
      await failManager.stopAll();
      await goodTransport.stop().catch(() => {});
    });

    it('should provide transport statistics', async () => {
      transportManager.registerTransport(httpTransport);

      httpTransport.onMessage(async (message) => {
        return await protocolHandler.handleMessage(message);
      });

      await transportManager.startTransport('http');

      const stats = transportManager.getTransportStats('http');
      expect(stats).toBeDefined();
      expect(stats?.connectionsActive).toBeGreaterThanOrEqual(0);
      expect(stats?.messagesReceived).toBeGreaterThanOrEqual(0);
    });

    it('should handle concurrent transport operations', async () => {
      transportManager.registerTransport(httpTransport);

      httpTransport.onMessage(async (message) => {
        return await protocolHandler.handleMessage(message);
      });

      // Start multiple operations concurrently
      const operations = [
        transportManager.startTransport('http'),
        Promise.resolve(transportManager.getTransportStats('http')),
        Promise.resolve(transportManager.getStatus())
      ];

      await Promise.all(operations);

      expect(transportManager.getActiveTransports()).toContain('http');
    });
  });

  describe('Session Isolation', () => {
    it('should maintain isolated sessions across transports', async () => {
      transportManager.registerTransport(httpTransport);

      httpTransport.onMessage(async (message) => {
        return await protocolHandler.handleMessage(message);
      });

      await transportManager.startTransport('http');

      const status = transportManager.getStatus();
      expect(status.totalTransports).toBe(1);
      expect(status.activeTransports).toBe(1);

      // Each transport should maintain its own connection state
      const httpStats = transportManager.getTransportStats('http');
      expect(httpStats).toBeDefined();
    });

    it('should handle transport-specific configurations independently', () => {
      // Use separate transport manager instances since transport names are fixed
      const manager1 = new TransportManager();
      const manager2 = new TransportManager();

      const stdio1 = new StdioTransport({
        type: TransportType.STDIO,
        encoding: 'utf8',
        bufferSize: 1024,
        logging: { enabled: false }
      });

      const http1 = new HTTPTransport({
        type: TransportType.HTTP,
        port: 0,
        logging: { enabled: false }
      });

      manager1.registerTransport(stdio1);
      manager2.registerTransport(http1);

      const transport1 = manager1.getTransport('stdio');
      const transport2 = manager2.getTransport('http');

      expect(transport1?.name).toBe('stdio');
      expect(transport2?.name).toBe('http');
      expect(transport1?.type).toBe(TransportType.STDIO);
      expect(transport2?.type).toBe(TransportType.HTTP);
    });
  });

  describe('Transport Lifecycle Events', () => {
    it('should emit transport events during lifecycle', async () => {
      const events: string[] = [];

      transportManager.onTransportEvent('transport:registered', (name) => {
        events.push(`registered:${name}`);
      });

      transportManager.onTransportEvent('transport:started', (name) => {
        events.push(`started:${name}`);
      });

      transportManager.onTransportEvent('transport:stopped', (name) => {
        events.push(`stopped:${name}`);
      });

      transportManager.registerTransport(httpTransport);

      httpTransport.onMessage(async (message) => {
        return await protocolHandler.handleMessage(message);
      });

      await transportManager.startTransport('http');
      await transportManager.stopTransport('http');

      expect(events).toContain('registered:http');
      expect(events).toContain('started:http');
      expect(events).toContain('stopped:http');
    });

    it('should handle graceful shutdown with timeout', async () => {
      transportManager.registerTransport(httpTransport);

      httpTransport.onMessage(async (message) => {
        return await protocolHandler.handleMessage(message);
      });

      await transportManager.startTransport('http');

      const shutdownPromise = transportManager.gracefulShutdown(5000);
      await expect(shutdownPromise).resolves.toBeUndefined();

      expect(transportManager.getActiveTransports()).toHaveLength(0);
    });
  });
});
