// HTTP transport implementation for ChatGPT integration with streaming support

import express, { Express, Request, Response } from "express";
import cors from "cors";
import { createServer, Server as HTTPServer } from "http";
import { 
  HTTPTransportConfig, 
  TransportType, 
  TransportEvents,
  MCPMessage,
  MCPResponse,
  LogLevel,
  TransportError,
  TransportErrorType,
  ConnectionInfo
} from "./interfaces.js";
import { BaseTransport } from "./base-transport.js";
import { TIMEOUTS, BUFFER_SIZES, NETWORK, HTTP_STATUS, JSONRPC_ERRORS, TIME } from "../config/index.js";
import { Logger } from "../logging/logger.js";

// HTTP transport for JSON-RPC 2.0 over HTTP with streaming support
export class HTTPTransport extends BaseTransport {
  private app: Express;
  private server?: HTTPServer;
  private connections: Map<string, ConnectionInfo> = new Map();
  private connectionCounter: number = 0;
  
  constructor(
    config: HTTPTransportConfig,
    events: TransportEvents = {},
    logger?: Logger
  ) {
    super("http", TransportType.HTTP, config, events, logger);
    
    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
  }
  
  public async start(): Promise<void> {
    if (this.running) {
      throw new TransportError(
        "HTTP transport is already running",
        TransportErrorType.CONNECTION_FAILED,
        this.name
      );
    }
    
    const httpConfig = this.config as HTTPTransportConfig;
    
    try {
      // Create HTTP server
      this.server = createServer(this.app);
      
      // Set up server event handlers
      this.server.on('connection', this.handleConnection.bind(this));
      this.server.on('error', this.handleServerError.bind(this));
      
      // Start listening
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new TransportError(
            `Timeout starting HTTP server on port ${httpConfig.port}`,
            TransportErrorType.TIMEOUT,
            this.name
          ));
        }, this.config.timeout || TIMEOUTS.HTTP_SERVER_START);
        
        this.server!.listen(httpConfig.port, httpConfig.host || NETWORK.DEFAULT_HTTP_HOST, () => {
          clearTimeout(timeout);
          resolve();
        });
        
        this.server!.once('error', (error) => {
          clearTimeout(timeout);
          reject(error);
        });
      });
      
      this.markStarted();
      
      this.logger.info(`HTTP transport started on ${httpConfig.host || NETWORK.DEFAULT_HTTP_HOST}:${httpConfig.port}`);
      
    } catch (error) {
      throw new TransportError(
        `Failed to start HTTP transport: ${error instanceof Error ? error.message : String(error)}`,
        TransportErrorType.CONNECTION_FAILED,
        this.name
      );
    }
  }
  
  public async stop(): Promise<void> {
    if (!this.running) {
      return;
    }
    
    try {
      // Close all active connections
      for (const [connectionId] of this.connections) {
        this.onDisconnection(connectionId);
      }
      this.connections.clear();
      
      // Close HTTP server
      if (this.server) {
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new TransportError(
              "Timeout stopping HTTP server",
              TransportErrorType.TIMEOUT,
              this.name
            ));
          }, this.config.timeout || TIMEOUTS.SHUTDOWN);
          
          this.server!.close((error) => {
            clearTimeout(timeout);
            if (error) {
              reject(error);
            } else {
              resolve();
            }
          });
        });
      }
      
      this.markStopped();
      
      this.logger.info("HTTP transport stopped");
      
    } catch (error) {
      this.handleError(error);
    }
  }
  
  public async sendResponse(response: MCPResponse): Promise<void> {
    // HTTP transport sends responses directly in request handlers
    // This method is called by base transport but actual sending happens in route handlers
    this.logger.debug(`Response prepared for HTTP transport`, { 
      responseId: response.id,
      hasResult: !!response.result,
      hasError: !!response.error
    });
  }
  
  public async sendNotification(notification: MCPMessage): Promise<void> {
    // HTTP transport doesn't support server-initiated notifications
    // Notifications are typically sent via streaming endpoints or webhooks
    this.logger.debug(`Notification prepared for HTTP transport`, { 
      method: notification.method
    });
    
    // For HTTP transport, notifications could be sent via:
    // 1. Server-Sent Events (streaming endpoint)
    // 2. WebHooks (if client provides callback URL)
    // 3. Polling mechanism
    
    // For now, just log the notification
    // In a real implementation, you might store notifications for polling
    // or send them via active streaming connections
  }
  
  private setupMiddleware(): void {
    const httpConfig = this.config as HTTPTransportConfig;
    
    // Request parsing
    this.app.use(express.json({ limit: BUFFER_SIZES.HTTP_BODY }));
    this.app.use(express.urlencoded({ extended: true }));
    
    // CORS configuration
    if (httpConfig.cors?.enabled !== false) {
      const corsOptions = {
        origin: httpConfig.cors?.origin || '*',
        methods: httpConfig.cors?.methods || ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: httpConfig.cors?.allowedHeaders || ['Content-Type', 'Authorization'],
        credentials: httpConfig.cors?.credentials || false
      };
      
      this.app.use(cors(corsOptions));
      this.logger.debug("CORS enabled", corsOptions);
    }
    
    // Request logging middleware
    if (this.config.logging?.enabled) {
      this.app.use((req, res, next) => {
        const connectionId = this.getConnectionId(req);
        
        this.logger.debug(`${req.method} ${req.url}`, {
          connectionId,
          userAgent: req.get('User-Agent'),
          contentType: req.get('Content-Type')
        });
        
        if (this.config.logging?.includeRequestBody && req.body) {
          this.logger.debug(`Request body: ${JSON.stringify(req.body)}`, { connectionId });
        }
        
        next();
      });
    }
    
    // Streaming support middleware
    if (httpConfig.streaming?.enabled) {
      this.app.use((req, res, next) => {
        // Set headers for streaming
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        
        if (httpConfig.streaming?.keepAlive) {
          const keepAliveTimeout = Math.floor(NETWORK.HEARTBEAT_INTERVAL / TIME.MS_PER_SECOND);
          res.setHeader('Keep-Alive', `timeout=${keepAliveTimeout}`);
        }
        
        next();
      });
    }
  }
  
  private setupRoutes(): void {
    // Health check endpoint
    this.app.get('/health', (req: Request, res: Response) => {
      const stats = this.getStats();
      res.json({
        status: 'healthy',
        transport: this.name,
        uptime: stats.uptime,
        connections: stats.connectionsActive,
        version: '1.0.0'
      });
    });
    
    // Root endpoint for service discovery
    this.app.get('/', (req: Request, res: Response) => {
      res.json({
        name: 'YouTrack MCP Server',
        version: '1.0.0',
        transport: this.name,
        description: 'YouTrack integration via MCP over HTTP',
        endpoints: {
          mcp: '/mcp',
          health: '/health'
        },
        capabilities: {
          streaming: (this.config as HTTPTransportConfig).streaming?.enabled || false,
          cors: (this.config as HTTPTransportConfig).cors?.enabled !== false
        }
      });
    });
    
    // Main MCP endpoint
    this.app.post('/mcp', async (req: Request, res: Response) => {
      const connectionId = this.getConnectionId(req);
      
      try {
        // Track connection
        this.trackConnection(req, connectionId);
        
        // Validate and process MCP message
        const message: MCPMessage = req.body;
        this.validateMessage(message);
        
        // Handle the message
        if (!this.messageHandler) {
          throw new TransportError(
            "No message handler registered",
            TransportErrorType.CONFIGURATION_ERROR,
            this.name,
            connectionId
          );
        }
        
        this.stats.messagesReceived++;
        
        // Trigger events
        if (this.events.onMessage) {
          this.events.onMessage(message, connectionId);
        }
        
        // Process message and get response
        const response = await this.messageHandler(message);
        
        // Handle notifications (no response needed)
        if (message.id === undefined) {
          this.logger.debug("Notification processed, sending 204", { connectionId });
          return res.status(HTTP_STATUS.NO_CONTENT).send();
        }
        
        // Send JSON-RPC response
        this.stats.messagesSent++;
        
        if (this.config.logging?.enabled && this.config.logging.includeResponseBody) {
          this.logger.debug(`Response: ${JSON.stringify(response)}`, { connectionId });
        }
        
        // Trigger response event
        if (this.events.onResponse) {
          this.events.onResponse(response, connectionId);
        }
        
        return res.json(response);
        
      } catch (error) {
        return this.handleHttpError(error, req, res, connectionId);
      }
    });
    
    // Streaming endpoint (for future use)
    this.app.get('/stream', (req: Request, res: Response) => {
      const httpConfig = this.config as HTTPTransportConfig;
      
      if (!httpConfig.streaming?.enabled) {
        res.status(HTTP_STATUS.NOT_FOUND).json({ error: 'Streaming not enabled' });
        return;
      }
      
      const connectionId = this.getConnectionId(req);
      
      // Set up Server-Sent Events
      res.writeHead(HTTP_STATUS.OK, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Cache-Control'
      });
      
      // Send initial connection event
      res.write(`data: ${JSON.stringify({ type: 'connected', connectionId })}\n\n`);
      
      // Set up heartbeat if configured
      let heartbeatInterval: NodeJS.Timeout | undefined;
      if (httpConfig.streaming?.heartbeatInterval) {
        heartbeatInterval = setInterval(() => {
          res.write(`data: ${JSON.stringify({ type: 'heartbeat', timestamp: Date.now() })}\n\n`);
        }, httpConfig.streaming.heartbeatInterval);
      }
      
      // Handle client disconnect
      req.on('close', () => {
        if (heartbeatInterval) {
          clearInterval(heartbeatInterval);
        }
        this.onDisconnection(connectionId);
      });
      
      this.trackConnection(req, connectionId);
      
      // Keep connection alive - no return needed for streaming
    });
    
    // Error handling middleware
    this.app.use((error: any, req: Request, res: Response, next: any) => {
      const connectionId = this.getConnectionId(req);
      this.handleHttpError(error, req, res, connectionId);
    });
  }
  
  private getConnectionId(req: Request): string {
    // Cache the ID on the request so repeated calls (normal path + error handler) return the same ID
    if (!(req as any)._connectionId) {
      const ip = req.ip || req.socket?.remoteAddress || 'unknown';
      (req as any)._connectionId = `http-${++this.connectionCounter}-${ip}-${Date.now()}`;
    }
    return (req as any)._connectionId;
  }

  private trackConnection(req: Request, connectionId: string): void {
    if (!this.connections.has(connectionId)) {
      const connectionInfo: ConnectionInfo = {
        id: connectionId,
        type: TransportType.HTTP,
        connectedAt: new Date(),
        lastActivity: new Date(),
        metadata: {
          ip: req.ip || req.socket?.remoteAddress,
          userAgent: req.get('User-Agent'),
          method: req.method,
          url: req.url
        }
      };
      
      this.connections.set(connectionId, connectionInfo);
      this.onConnection(connectionId);
    } else {
      // Update last activity
      const connection = this.connections.get(connectionId)!;
      connection.lastActivity = new Date();
    }
  }
  
  private handleConnection(socket: any): void {
    const connectionId = `socket-${++this.connectionCounter}`;
    
    socket.on('close', () => {
      this.connections.delete(connectionId);
      this.onDisconnection(connectionId);
    });
    
    socket.on('error', (error: Error) => {
      this.handleError(error, connectionId);
    });
  }
  
  private handleServerError(error: Error): void {
    this.handleError(new TransportError(
      `HTTP server error: ${error.message}`,
      TransportErrorType.CONNECTION_FAILED,
      this.name
    ));
  }
  
  private handleHttpError(error: any, req: Request, res: Response, connectionId: string): void {
    this.handleError(error, connectionId);
    
    // Don't send response if already sent
    if (res.headersSent) {
      return;
    }
    
    // Create JSON-RPC error response
    const message = error instanceof Error ? error.message : String(error);
    // Use type annotation to allow all JSONRPC error codes
    let code: number = JSONRPC_ERRORS.SERVER_ERROR;
    
    if (error instanceof SyntaxError && (error as any).type === 'entity.parse.failed') {
      // Express body-parser throws SyntaxError for malformed JSON bodies
      code = JSONRPC_ERRORS.PARSE_ERROR;
    } else if (error instanceof TransportError) {
      switch (error.type) {
        case TransportErrorType.INVALID_MESSAGE:
          code = JSONRPC_ERRORS.PARSE_ERROR;
          break;
        case TransportErrorType.CONFIGURATION_ERROR:
          code = JSONRPC_ERRORS.METHOD_NOT_FOUND;
          break;
        case TransportErrorType.TIMEOUT:
          code = JSONRPC_ERRORS.INTERNAL_ERROR;
          break;
      }
    }
    
    const errorResponse = this.createErrorResponse(
      req.body?.id || null,
      code,
      message
    );
    
    res.status(HTTP_STATUS.OK).json(errorResponse);
  }
}