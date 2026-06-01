// Simplified integration tests for multi-transport functionality
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TransportManager } from '../../src/transport/transport-manager.js';
import { HTTPTransport } from '../../src/transport/http-transport.js';
import { MCPProtocolHandler } from '../../src/transport/mcp-protocol.js';
import { TransportType } from '../../src/transport/interfaces.js';
import { getToolsObject, getMcpSchemas } from '../../src/tools/index.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';
import { TIMEOUTS, NETWORK } from '../../src/config/constants.js';

describe('Multi-Transport Integration Tests (Simplified)', () => {
  let transportManager: TransportManager;
  let httpTransport: HTTPTransport;
  let protocolHandler: MCPProtocolHandler;

  beforeEach(() => {
    transportManager = new TransportManager();
    protocolHandler = new MCPProtocolHandler({
      toolRegistry: {
        getToolsObject,
        getMcpSchemas
      },
      logger: createLogger('MCPProtocol', LogLevel.ERROR)
    });
    
    httpTransport = new HTTPTransport({
      type: TransportType.HTTP,
      port: 0, // Use random available port
      host: 'localhost',
      timeout: TIMEOUTS.DEFAULT_OPERATION,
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
    await transportManager.stopAll();
  });

  describe('Transport Manager Basic Operations', () => {
    it('should register and manage transports', () => {
      transportManager.registerTransport(httpTransport);
      
      const allTransports = transportManager.getAllTransports();
      expect(allTransports).toHaveLength(1);
      expect(allTransports[0].type).toBe(TransportType.HTTP);
    });

    it('should start and stop HTTP transport', async () => {
      transportManager.registerTransport(httpTransport);
      
      await transportManager.startAll();
      
      const activeTransports = transportManager.getActiveTransports();
      expect(activeTransports.length).toBeGreaterThan(0);
      
      await transportManager.stopAll();
      
      const activeAfterStop = transportManager.getActiveTransports();
      expect(activeAfterStop).toHaveLength(0);
    });

    it('should provide transport status', () => {
      transportManager.registerTransport(httpTransport);
      
      const status = transportManager.getStatus();
      expect(status.totalTransports).toBe(1);
      expect(status.activeTransports).toBe(0); // Not started yet
      expect(status.transportDetails).toHaveLength(1);
    });
  });

  describe('HTTP Transport Functionality', () => {
    it('should start HTTP server on available port', async () => {
      await httpTransport.start();
      
      expect(httpTransport.isRunning()).toBe(true);
      
      await httpTransport.stop();
      
      expect(httpTransport.isRunning()).toBe(false);
    });

    it('should handle concurrent start/stop operations', async () => {
      const operations = [
        httpTransport.start(),
        httpTransport.start(), // Should handle duplicate starts
      ];

      // First start should succeed, second should be handled gracefully
      await Promise.allSettled(operations);
      
      expect(httpTransport.isRunning()).toBe(true);
      
      await httpTransport.stop();
    });
  });

  describe('Transport Statistics', () => {
    it('should track basic transport statistics', async () => {
      transportManager.registerTransport(httpTransport);
      
      const stats = transportManager.getTransportStats('http');
      expect(stats).toBeDefined();
      expect(stats?.connectionsActive).toBeGreaterThanOrEqual(0);
      expect(stats?.messagesReceived).toBeGreaterThanOrEqual(0);
    });

    it('should provide all transport statistics', () => {
      transportManager.registerTransport(httpTransport);
      
      const allStats = transportManager.getAllStats();
      expect(allStats).toBeDefined();
      expect(allStats['http']).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid transport operations gracefully', () => {
      expect(() => {
        transportManager.getTransport('nonexistent');
      }).not.toThrow();
      
      const nonexistentTransport = transportManager.getTransport('nonexistent');
      expect(nonexistentTransport).toBeUndefined();
    });

    it('should handle transport startup failures', async () => {
      const invalidTransport = new HTTPTransport({
        type: TransportType.HTTP,
        port: -1, // Invalid port
        timeout: TIMEOUTS.DEFAULT_OPERATION,
        logging: { enabled: false }
      });

      transportManager.registerTransport(invalidTransport);
      
      // Should not throw, but should handle failure gracefully
      await transportManager.startAll();
      
      const activeTransports = transportManager.getActiveTransports();
      expect(activeTransports).toHaveLength(0); // Failed to start
    });
  });
});