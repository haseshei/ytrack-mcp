// Integration tests for multi-transport functionality
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TransportManager } from '../../src/transport/transport-manager.js';
import { StdioTransport } from '../../src/transport/stdio-transport.js';
import { HTTPTransport } from '../../src/transport/http-transport.js';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { 
  TransportType, 
  LogLevel,
  MCPMessage,
  MCPResponse 
} from '../../src/transport/interfaces.js';

describe('Multi-Transport Integration Tests', () => {
  let transportManager: TransportManager;
  let stdioTransport: StdioTransport;
  let httpTransport: HTTPTransport;
  let protocolHandler: MCPProtocolHandler;

  beforeEach(() => {
    transportManager = new TransportManager();
    protocolHandler = new MCPProtocolHandler();
    
    // Create transport instances with test configurations
    stdioTransport = new StdioTransport({
      type: TransportType.STDIO,
      encoding: 'utf8',
      bufferSize: 1024,
      timeout: 5000,
      logging: {
        enabled: false
      }
    });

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
      transportManager.registerTransport(stdioTransport);
      transportManager.registerTransport(httpTransport);

      const allTransports = transportManager.getAllTransports();
      expect(allTransports).toHaveLength(2);
      expect(allTransports.map(t => t.name)).toContain('stdio');
      expect(allTransports.map(t => t.name)).toContain('http');
    });

    it('should prevent duplicate transport registration', () => {
      transportManager.registerTransport(stdioTransport);
      
      expect(() => {
        transportManager.registerTransport(stdioTransport);
      }).toThrow('Transport with name \'stdio\' is already registered');
    });

    it('should start and stop all transports', async () => {
      transportManager.registerTransport(httpTransport); // Only HTTP for this test
      
      await transportManager.startAll();
      
      const activeTransports = transportManager.getActiveTransports();
      expect(activeTransports).toContain('http');
      
      await transportManager.stopAll();
      
      const activeAfterStop = transportManager.getActiveTransports();
      expect(activeAfterStop).toHaveLength(0);
    });

    it('should handle transport startup failures gracefully', async () => {
      // Create a transport that will fail to start
      const failingTransport = new HTTPTransport({
        type: TransportType.HTTP,
        port: -1, // Invalid port
        timeout: 1000,
        logging: { enabled: false }
      });

      transportManager.registerTransport(failingTransport);
      transportManager.registerTransport(httpTransport);

      // Should not throw, but should handle failures
      await transportManager.startAll();
      
      const activeTransports = transportManager.getActiveTransports();
      expect(activeTransports).toContain('http');
      expect(activeTransports).not.toContain('http'); // The failing one won't be active
    });

    it('should provide transport statistics', async () => {
      transportManager.registerTransport(httpTransport);
      await transportManager.startTransport('test-http');

      const stats = transportManager.getTransportStats('test-http');
      expect(stats).toBeDefined();
      expect(stats?.connectionsActive).toBeGreaterThanOrEqual(0);
      expect(stats?.messagesReceived).toBeGreaterThanOrEqual(0);
    });

    it('should handle concurrent transport operations', async () => {
      transportManager.registerTransport(httpTransport);
      
      // Start multiple operations concurrently
      const operations = [
        transportManager.startTransport('test-http'),
        transportManager.getTransportStats('test-http'),
        transportManager.getStatus()
      ];

      await Promise.all(operations);
      
      expect(transportManager.getActiveTransports()).toContain('test-http');
    });
  });

  describe('Session Isolation', () => {
    it('should maintain isolated sessions across transports', async () => {
      transportManager.registerTransport(httpTransport);
      await transportManager.startTransport('test-http');

      const status = transportManager.getStatus();
      expect(status.totalTransports).toBe(1);
      expect(status.activeTransports).toBe(1);
      
      // Each transport should maintain its own connection state
      const httpStats = transportManager.getTransportStats('test-http');
      expect(httpStats).toBeDefined();
    });

    it('should handle transport-specific configurations independently', () => {
      const stdio1 = new StdioTransport({
        name: 'stdio-1',
        type: TransportType.STDIO,
        encoding: 'utf8',
        bufferSize: 1024,
        logging: { enabled: false }
      });

      const stdio2 = new StdioTransport({
        name: 'stdio-2', 
        type: TransportType.STDIO,
        encoding: 'ascii',
        bufferSize: 2048,
        logging: { enabled: true }
      });

      transportManager.registerTransport(stdio1);
      transportManager.registerTransport(stdio2);

      const transport1 = transportManager.getTransport('stdio-1');
      const transport2 = transportManager.getTransport('stdio-2');

      expect(transport1?.name).toBe('stdio-1');
      expect(transport2?.name).toBe('stdio-2');
      expect(transport1?.type).toBe(TransportType.STDIO);
      expect(transport2?.type).toBe(TransportType.STDIO);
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
      await transportManager.startTransport('test-http');
      await transportManager.stopTransport('test-http');

      expect(events).toContain('registered:test-http');
      expect(events).toContain('started:test-http');
      expect(events).toContain('stopped:test-http');
    });

    it('should handle graceful shutdown with timeout', async () => {
      transportManager.registerTransport(httpTransport);
      await transportManager.startTransport('test-http');

      const shutdownPromise = transportManager.gracefulShutdown(5000);
      await expect(shutdownPromise).resolves.toBeUndefined();
      
      expect(transportManager.getActiveTransports()).toHaveLength(0);
    });
  });
});