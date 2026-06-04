#!/usr/bin/env node

// Multi-transport MCP server that supports both stdio and HTTP transports

import {
  TransportManagerImpl,
  HTTPTransport,
  MCPProtocolHandler,
  HTTPTransportConfig,
  TransportError
} from "./transport/index.js";
import { Server as MCPServer } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  McpError,
  ErrorCode,
} from "@modelcontextprotocol/sdk/types.js";
import { assertEnv } from "./util.js";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { TIMEOUTS, NETWORK, RATE_LIMIT, TIME } from "./config/index.js";
import { createLogger, LogLevel } from "./logging/logger.js";
import { getToolsObject, getMcpSchemas } from "./tools/index.js";
import { warmupCache, getMetadataCache } from "./youtrack/metadata-cache-integration.js";
import { validateAndLogBulkUpdateConfig } from "./bulk/config-validator.js";
import { BULK_UPDATE_CONFIG } from "./config/index.js";
import { ConnectionPool } from "./youtrack/connection-pool.js";
import { getYouTrackClient } from "./youtrack/client.js";
import { setRepositoryContainer } from "./ports/container.js";
import { YouTrackIssueRepository } from "./adapters/youtrack/youtrack-issue-repository.js";
import { YouTrackProjectRepository } from "./adapters/youtrack/youtrack-project-repository.js";
import { YouTrackArticleRepository } from "./adapters/youtrack/youtrack-article-repository.js";
import { YouTrackWorkItemRepository } from "./adapters/youtrack/youtrack-work-item-repository.js";
import { YouTrackCommentRepository } from "./adapters/youtrack/youtrack-comment-repository.js";
import { YouTrackUserRepository } from "./adapters/youtrack/youtrack-user-repository.js";
import { CachedIssueRepository } from "./adapters/cache/cached-issue-repository.js";
import { CachedProjectRepository } from "./adapters/cache/cached-project-repository.js";

// Ensure environment variables are set
assertEnv("YT_BASE");
assertEnv("YT_TOKEN");

// Configuration from environment variables
const STDIO_ENABLED = process.env.STDIO_ENABLED !== "false"; // Default: enabled
const HTTP_ENABLED = process.env.HTTP_ENABLED === "true";    // Default: disabled (opt-in)
const HTTP_PORT = Number(process.env.HTTP_PORT || NETWORK.DEFAULT_HTTP_PORT);
const HTTP_HOST = process.env.HTTP_HOST || NETWORK.DEFAULT_HTTP_HOST;
const CORS_ORIGIN = process.env.CORS_ORIGIN;
const LOG_LEVEL = (process.env.LOG_LEVEL as LogLevel) || LogLevel.INFO;
const STREAMING_ENABLED = process.env.STREAMING_ENABLED === "true"; // Default: disabled

// Multi-transport server class
class MultiTransportMCPServer {
  private transportManager: TransportManagerImpl;
  // protocolHandler is only used for the optional HTTP transport path.
  // The primary STDIO path now uses the SDK Server + StdioServerTransport directly.
  private protocolHandler: MCPProtocolHandler;
  private sdkServer?: MCPServer;
  private shutdownHandlers: Array<() => Promise<void>> = [];
  private logger: ReturnType<typeof createLogger>;
  private connectionPool?: ConnectionPool;

  constructor() {
    // Create logger for server component
    this.logger = createLogger('MCPServer', LOG_LEVEL);

    // Create logger for transport manager
    const transportManagerLogger = createLogger('TransportManager', LOG_LEVEL);
    this.transportManager = new TransportManagerImpl(transportManagerLogger);

    // Create logger for protocol handler
    const protocolLogger = createLogger('MCPProtocol', LOG_LEVEL);

    // Protocol handler retained for the optional HTTP transport.
    this.protocolHandler = new MCPProtocolHandler({
      toolRegistry: {
        getToolsObject,
        getMcpSchemas
      },
      logger: protocolLogger
    });

    this.setupEventHandlers();
    this.setupShutdownHandlers();
  }
  
  public async start(): Promise<void> {
    this.logger.info("Starting YouTrack MCP Multi-Transport Server");
    
    try {
      // Validate and log bulk update configuration
      validateAndLogBulkUpdateConfig(BULK_UPDATE_CONFIG);

      // Initialise connection pool and wire it into the YouTrack client
      this.connectionPool = new ConnectionPool();
      getYouTrackClient(undefined, this.connectionPool);
      this.logger.info("Connection pool initialised");

      // Build and register the repository container.
      // Tools access repositories via getRepositoryContainer() instead of
      // depending on the HTTP client directly (hexagonal outbound ports).
      const metadataCache = getMetadataCache();
      setRepositoryContainer({
        issues: new CachedIssueRepository(
          new YouTrackIssueRepository(),
          metadataCache
        ),
        projects: new CachedProjectRepository(
          new YouTrackProjectRepository(),
          metadataCache
        ),
        articles: new YouTrackArticleRepository(),
        workItems: new YouTrackWorkItemRepository(),
        comments: new YouTrackCommentRepository(),
        users: new YouTrackUserRepository(),
      });
      this.logger.info("Repository container initialised");

      // Configure and register transports based on environment
      await this.configureTransports();
      
      // Start all registered transports
      await this.transportManager.startAll();
      
      const activeTransports = this.transportManager.getActiveTransports();
      this.logger.info("Server started successfully", { 
        transports: activeTransports 
      });
      
      // Warm up metadata cache with common projects
      // This runs in the background and doesn't block server startup
      warmupCache().catch(error => {
        this.logger.warn("Cache warmup failed (non-critical)", {
          error: error instanceof Error ? error.message : String(error)
        });
      });
      
      // Log server status
      this.logServerStatus();
      
    } catch (error) {
      this.logger.error("Failed to start server", {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }
  
  public async stop(): Promise<void> {
    this.logger.info("Stopping YouTrack MCP Multi-Transport Server");
    
    try {
      // Execute shutdown handlers
      for (const handler of this.shutdownHandlers) {
        await handler();
      }

      // Shut down connection pool
      await this.connectionPool?.shutdown();

      // Destroy metadata cache — cancels the cleanup interval timer
      getMetadataCache().destroy();

      // Close SDK server (STDIO path)
      await this.sdkServer?.close();

      // Stop all transports (HTTP path)
      await this.transportManager.gracefulShutdown(TIMEOUTS.SHUTDOWN);
      
      this.logger.info("Server stopped successfully");
      
    } catch (error) {
      this.logger.error("Error during shutdown", {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }
  
  private async configureTransports(): Promise<void> {
    // Configure SDK-based STDIO transport (primary path for Claude Code / Kiro)
    if (STDIO_ENABLED) {
      const server = new MCPServer(
        { name: "youtrack-mcp", version: "0.1.0" },
        { capabilities: { tools: { listChanged: true } } }
      );

      server.setRequestHandler(ListToolsRequestSchema, async () => ({
        tools: Object.values(getMcpSchemas()),
      }));

      server.setRequestHandler(CallToolRequestSchema, async (request) => {
        const { name, arguments: args } = request.params;
        const tools = getToolsObject();
        if (!(name in tools)) {
          throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
        }
        const tool = tools[name]!;
        const parsed = tool.input.parse(args ?? {});
        return await tool.handler(parsed as never);
      });

      this.sdkServer = server;
      const sdkTransport = new StdioServerTransport();
      await server.connect(sdkTransport);

      this.logger.info("SDK StdioServerTransport connected — ready for Claude Code / Kiro");
    }
    
    // Configure HTTP Transport for ChatGPT integration
    if (HTTP_ENABLED) {
      const httpConfig: HTTPTransportConfig = {
        enabled: true,
        port: HTTP_PORT,
        host: HTTP_HOST,
        timeout: TIMEOUTS.DEFAULT_OPERATION,
        maxConnections: NETWORK.MAX_HTTP_CONNECTIONS,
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
          ...(STREAMING_ENABLED && { heartbeatInterval: NETWORK.HEARTBEAT_INTERVAL })
        },
        rateLimit: {
          enabled: false, // Disabled for now, can be enabled later
          windowMs: RATE_LIMIT.WINDOW_MS,
          maxRequests: RATE_LIMIT.MAX_REQUESTS
        },
        logging: {
          enabled: true,
          level: LOG_LEVEL,
          includeRequestBody: LOG_LEVEL === LogLevel.DEBUG,
          includeResponseBody: LOG_LEVEL === LogLevel.DEBUG
        }
      };
      
      // Create logger for HTTP transport
      const httpLogger = createLogger('Transport:http', LOG_LEVEL);
      
      const httpTransport = new HTTPTransport(httpConfig, {
        onStart: () => console.error(`HTTP transport started on ${HTTP_HOST}:${HTTP_PORT} - ready for ChatGPT integration`),
        onStop: () => console.error("HTTP transport stopped"),
        onError: (error) => console.error(`HTTP transport error: ${error.message}`),
        onConnection: (id) => console.error(`HTTP connection established: ${id}`),
        onDisconnection: (id) => console.error(`HTTP connection closed: ${id}`)
      }, httpLogger);
      
      // Set up message handler
      httpTransport.onMessage(this.protocolHandler.handleMessage.bind(this.protocolHandler));
      
      // Set up notification handler for tools/list_changed events
      this.protocolHandler.onNotification((notification) => {
        httpTransport.sendNotification(notification).catch(error => {
          console.error(`Failed to send notification via HTTP: ${error.message}`);
        });
      });
      
      this.transportManager.registerTransport(httpTransport);
      this.logger.info("Configured HTTP transport for ChatGPT integration", { port: HTTP_PORT });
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
      this.logger.info("Transport started", { transport: name });
    });
    
    this.transportManager.onTransportEvent('transport:stopped', (name) => {
      this.logger.info("Transport stopped", { transport: name });
    });
    
    this.transportManager.onTransportEvent('transport:start-failed', (name, data) => {
      this.logger.error("Transport start failed", { 
        transport: name, 
        error: data?.error 
      });
    });
    
    this.transportManager.onTransportEvent('transport:stop-failed', (name, data) => {
      this.logger.error("Transport stop failed", { 
        transport: name, 
        error: data?.error 
      });
    });
    
    this.transportManager.onTransportEvent('transports:started', (_, data) => {
      this.logger.info("All transports startup complete", {
        successful: data?.successful,
        failed: data?.failed
      });
    });
    
    this.transportManager.onTransportEvent('transports:stopped', (_, data) => {
      this.logger.info("All transports shutdown complete", {
        successful: data?.successful,
        failed: data?.failed
      });
    });
  }
  
  private setupShutdownHandlers(): void {
    // Graceful shutdown on process signals
    const shutdown = async (signal: string) => {
      this.logger.info("Received shutdown signal", { signal });
      try {
        await this.stop();
        process.exit(0);
      } catch (error) {
        this.logger.error("Error during shutdown", {
          error: error instanceof Error ? error.message : String(error)
        });
        process.exit(1);
      }
    };
    
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGHUP', () => shutdown('SIGHUP'));
    
    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      this.logger.error("Uncaught Exception", { 
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
      shutdown('uncaughtException').catch(() => process.exit(1));
    });
    
    process.on('unhandledRejection', (reason, promise) => {
      this.logger.error("Unhandled Rejection", { 
        reason: reason instanceof Error ? reason.message : String(reason),
        promise: String(promise)
      });
      shutdown('unhandledRejection').catch(() => process.exit(1));
    });
  }
  
  private logServerStatus(): void {
    const status = this.transportManager.getStatus();
    const allStats = this.transportManager.getAllStats();
    
    // Log aggregate stats
    const totalConnections = Object.values(allStats).reduce((sum, stat) => sum + stat.connectionsActive, 0);
    const totalMessages = Object.values(allStats).reduce((sum, stat) => sum + stat.messagesReceived, 0);
    
    this.logger.info("Server status", {
      totalTransports: status.totalTransports,
      activeTransports: status.activeTransports,
      totalConnections,
      totalMessages,
      transports: status.transportDetails.map(t => ({
        name: t.name,
        type: t.type,
        running: t.running,
        stats: t.stats ? {
          connectionsActive: t.stats.connectionsActive,
          connectionsTotal: t.stats.connectionsTotal,
          messagesReceived: t.stats.messagesReceived,
          messagesSent: t.stats.messagesSent,
          errorsTotal: t.stats.errorsTotal,
          uptimeSeconds: Math.round(t.stats.uptime / TIME.MS_PER_SECOND)
        } : undefined
      }))
    });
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
  const mainLogger = createLogger('Main', LOG_LEVEL);
  const server = new MultiTransportMCPServer();
  
  try {
    await server.start();
    
    // Keep the process alive
    mainLogger.info("Server is running. Press Ctrl+C to stop.");
    
    // Optional: Set up status reporting interval
    if (LOG_LEVEL === LogLevel.DEBUG) {
      setInterval(() => {
        const status = server.getStatus();
        const totalConnections = Object.values(status.stats).reduce((sum, stat) => sum + stat.connectionsActive, 0);
        mainLogger.debug("Status report", {
          activeTransports: status.transports.activeTransports,
          totalConnections
        });
      }, NETWORK.STATUS_REPORT_INTERVAL);
    }
    
  } catch (error) {
    mainLogger.error("Failed to start server", {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });
    process.exit(1);
  }
}

// Start the server.
// Resolve symlinks before comparing so `youtrack-mcp` (npm-linked binary)
// and `node dist/mcp-multi-transport-server.js` both trigger main().
const isEntrypoint = (() => {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1] ?? '')).href;
  } catch {
    // Fallback: if we can't resolve the path just compare raw
    return import.meta.url === `file://${process.argv[1]}`;
  }
})();

if (isEntrypoint) {
  main().catch((error) => {
    // Use console.error here as logger may not be initialized yet
    console.error("Server startup failed:", error);
    process.exit(1);
  });
}

export { MultiTransportMCPServer };