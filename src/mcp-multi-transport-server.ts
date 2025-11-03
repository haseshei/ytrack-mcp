#!/usr/bin/env node

// Multi-transport MCP server that supports both stdio and HTTP transports

import { 
  TransportManagerImpl,
  StdioTransport,
  HTTPTransport,
  MCPProtocolHandler,
  StdioTransportConfig,
  HTTPTransportConfig,
  LogLevel,
  TransportError
} from "./transport/index.js";
import { assertEnv } from "./util.js";

// Ensure environment variables are set
assertEnv("YT_BASE");
assertEnv("YT_TOKEN");

// Create resource directories if they don't exist
import fs from "node:fs";
const REPO_ROOT = process.env.RESOURCE_REPO || "/data/repo";
const DOCS_ROOT = process.env.RESOURCE_DOCS || "/data/docs";

try {
  if (!fs.existsSync(REPO_ROOT)) {
    fs.mkdirSync(REPO_ROOT, { recursive: true });
    console.error(`Created resource directory: ${REPO_ROOT}`);
  }
  if (!fs.existsSync(DOCS_ROOT)) {
    fs.mkdirSync(DOCS_ROOT, { recursive: true });
    console.error(`Created resource directory: ${DOCS_ROOT}`);
  }
} catch (e) {
  console.error(`Warning: Could not create resource directories:`, e);
}

// Configuration from environment variables
const STDIO_ENABLED = process.env.STDIO_ENABLED !== "false"; // Default: enabled
const HTTP_ENABLED = process.env.HTTP_ENABLED !== "false";   // Default: enabled
const HTTP_PORT = Number(process.env.HTTP_PORT || 3000);
const HTTP_HOST = process.env.HTTP_HOST || "0.0.0.0";
const CORS_ORIGIN = process.env.CORS_ORIGIN;
const LOG_LEVEL = (process.env.LOG_LEVEL as LogLevel) || LogLevel.INFO;
const STREAMING_ENABLED = process.env.STREAMING_ENABLED === "true"; // Default: disabled

// Multi-transport server class
class MultiTransportMCPServer {
  private transportManager: TransportManagerImpl;
  private protocolHandler: MCPProtocolHandler;
  private shutdownHandlers: Array<() => Promise<void>> = [];
  
  constructor() {
    this.transportManager = new TransportManagerImpl();
    this.protocolHandler = new MCPProtocolHandler();
    
    this.setupEventHandlers();
    this.setupShutdownHandlers();
  }
  
  public async start(): Promise<void> {
    console.error("Starting YouTrack MCP Multi-Transport Server...");
    
    try {
      // Configure and register transports based on environment
      await this.configureTransports();
      
      // Start all registered transports
      await this.transportManager.startAll();
      
      const activeTransports = this.transportManager.getActiveTransports();
      console.error(`Server started successfully with transports: ${activeTransports.join(', ')}`);
      
      // Log server status
      this.logServerStatus();
      
    } catch (error) {
      console.error(`Failed to start server: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  }
  
  public async stop(): Promise<void> {
    console.error("Stopping YouTrack MCP Multi-Transport Server...");
    
    try {
      // Execute shutdown handlers
      for (const handler of this.shutdownHandlers) {
        await handler();
      }
      
      // Stop all transports
      await this.transportManager.gracefulShutdown(10000);
      
      console.error("Server stopped successfully");
      
    } catch (error) {
      console.error(`Error during shutdown: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  }
  
  private async configureTransports(): Promise<void> {
    // Configure Stdio Transport for Kiro integration
    if (STDIO_ENABLED) {
      const stdioConfig: StdioTransportConfig = {
        enabled: true,
        timeout: 30000, // 30 seconds
        encoding: 'utf8',
        bufferSize: 1024 * 1024, // 1MB
        logging: {
          enabled: true,
          level: LOG_LEVEL,
          includeRequestBody: LOG_LEVEL === LogLevel.DEBUG,
          includeResponseBody: LOG_LEVEL === LogLevel.DEBUG
        }
      };
      
      const stdioTransport = new StdioTransport(stdioConfig, {
        onStart: () => console.error("Stdio transport started - ready for Kiro integration"),
        onStop: () => console.error("Stdio transport stopped"),
        onError: (error) => console.error(`Stdio transport error: ${error.message}`),
        onConnection: (id) => console.error(`Stdio connection established: ${id}`),
        onDisconnection: (id) => console.error(`Stdio connection closed: ${id}`)
      });
      
      // Set up message handler
      stdioTransport.onMessage(this.protocolHandler.handleMessage.bind(this.protocolHandler));
      
      // Set up notification handler for tools/list_changed events
      this.protocolHandler.onNotification((notification) => {
        stdioTransport.sendNotification(notification).catch(error => {
          console.error(`Failed to send notification via stdio: ${error.message}`);
        });
      });
      
      this.transportManager.registerTransport(stdioTransport);
      console.error("Configured Stdio transport for Kiro integration");
    }
    
    // Configure HTTP Transport for ChatGPT integration
    if (HTTP_ENABLED) {
      const httpConfig: HTTPTransportConfig = {
        enabled: true,
        port: HTTP_PORT,
        host: HTTP_HOST,
        timeout: 30000, // 30 seconds
        maxConnections: 100,
        cors: {
          enabled: true,
          origin: CORS_ORIGIN ? CORS_ORIGIN.split(',') : '*',
          methods: ['GET', 'POST', 'OPTIONS'],
          allowedHeaders: ['Content-Type', 'Authorization'],
          credentials: false
        },
        streaming: {
          enabled: STREAMING_ENABLED,
          keepAlive: true,
          ...(STREAMING_ENABLED && { heartbeatInterval: 30000 }) // 30 seconds
        },
        rateLimit: {
          enabled: false, // Disabled for now, can be enabled later
          windowMs: 60000, // 1 minute
          maxRequests: 100
        },
        logging: {
          enabled: true,
          level: LOG_LEVEL,
          includeRequestBody: LOG_LEVEL === LogLevel.DEBUG,
          includeResponseBody: LOG_LEVEL === LogLevel.DEBUG
        }
      };
      
      const httpTransport = new HTTPTransport(httpConfig, {
        onStart: () => console.error(`HTTP transport started on ${HTTP_HOST}:${HTTP_PORT} - ready for ChatGPT integration`),
        onStop: () => console.error("HTTP transport stopped"),
        onError: (error) => console.error(`HTTP transport error: ${error.message}`),
        onConnection: (id) => console.error(`HTTP connection established: ${id}`),
        onDisconnection: (id) => console.error(`HTTP connection closed: ${id}`)
      });
      
      // Set up message handler
      httpTransport.onMessage(this.protocolHandler.handleMessage.bind(this.protocolHandler));
      
      // Set up notification handler for tools/list_changed events
      this.protocolHandler.onNotification((notification) => {
        httpTransport.sendNotification(notification).catch(error => {
          console.error(`Failed to send notification via HTTP: ${error.message}`);
        });
      });
      
      this.transportManager.registerTransport(httpTransport);
      console.error(`Configured HTTP transport for ChatGPT integration (port ${HTTP_PORT})`);
    }
    
    if (!STDIO_ENABLED && !HTTP_ENABLED) {
      throw new TransportError(
        "No transports enabled. Enable at least one transport (STDIO_ENABLED or HTTP_ENABLED)",
        "CONFIGURATION_ERROR" as any,
        "server"
      );
    }
  }
  
  private setupEventHandlers(): void {
    // Transport manager events
    this.transportManager.onTransportEvent('transport:started', (name) => {
      console.error(`Transport started: ${name}`);
    });
    
    this.transportManager.onTransportEvent('transport:stopped', (name) => {
      console.error(`Transport stopped: ${name}`);
    });
    
    this.transportManager.onTransportEvent('transport:start-failed', (name, data) => {
      console.error(`Transport start failed: ${name} - ${data?.error}`);
    });
    
    this.transportManager.onTransportEvent('transport:stop-failed', (name, data) => {
      console.error(`Transport stop failed: ${name} - ${data?.error}`);
    });
    
    this.transportManager.onTransportEvent('transports:started', (_, data) => {
      console.error(`All transports startup complete: ${data?.successful} successful, ${data?.failed} failed`);
    });
    
    this.transportManager.onTransportEvent('transports:stopped', (_, data) => {
      console.error(`All transports shutdown complete: ${data?.successful} successful, ${data?.failed} failed`);
    });
  }
  
  private setupShutdownHandlers(): void {
    // Graceful shutdown on process signals
    const shutdown = async (signal: string) => {
      console.error(`Received ${signal}, initiating graceful shutdown...`);
      try {
        await this.stop();
        process.exit(0);
      } catch (error) {
        console.error(`Error during shutdown: ${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
      }
    };
    
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGHUP', () => shutdown('SIGHUP'));
    
    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      console.error('Uncaught Exception:', error);
      shutdown('uncaughtException').catch(() => process.exit(1));
    });
    
    process.on('unhandledRejection', (reason, promise) => {
      console.error('Unhandled Rejection at:', promise, 'reason:', reason);
      shutdown('unhandledRejection').catch(() => process.exit(1));
    });
  }
  
  private logServerStatus(): void {
    const status = this.transportManager.getStatus();
    const stats = this.transportManager.getAllStats();
    
    console.error("\n=== Server Status ===");
    console.error(`Total transports: ${status.totalTransports}`);
    console.error(`Active transports: ${status.activeTransports}`);
    
    for (const transport of status.transportDetails) {
      console.error(`  ${transport.name} (${transport.type}): ${transport.running ? 'RUNNING' : 'STOPPED'}`);
      if (transport.stats) {
        console.error(`    Connections: ${transport.stats.connectionsActive}/${transport.stats.connectionsTotal}`);
        console.error(`    Messages: ${transport.stats.messagesReceived} received, ${transport.stats.messagesSent} sent`);
        console.error(`    Errors: ${transport.stats.errorsTotal}`);
        console.error(`    Uptime: ${Math.round(transport.stats.uptime / 1000)}s`);
      }
    }
    
    console.error("===================\n");
  }
  
  public getStatus() {
    return {
      server: "youtrack-mcp-multi-transport",
      version: "0.1.0",
      transports: this.transportManager.getStatus(),
      stats: this.transportManager.getAllStats()
    };
  }
}

// Main execution
async function main() {
  const server = new MultiTransportMCPServer();
  
  try {
    await server.start();
    
    // Keep the process alive
    console.error("Server is running. Press Ctrl+C to stop.");
    
    // Optional: Set up status reporting interval
    if (LOG_LEVEL === LogLevel.DEBUG) {
      setInterval(() => {
        const status = server.getStatus();
        console.error(`[STATUS] Active transports: ${status.transports.activeTransports}, Total connections: ${
          Object.values(status.stats).reduce((sum, stat) => sum + stat.connectionsActive, 0)
        }`);
      }, 60000); // Every minute
    }
    
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

// Start the server
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("Server startup failed:", error);
    process.exit(1);
  });
}

export { MultiTransportMCPServer };