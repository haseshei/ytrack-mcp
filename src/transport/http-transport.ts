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

// HTTP transport for JSON-RPC 2.0 over HTTP with streaming support
export class HTTPTransport extends BaseTransport {
  private app: Express;
  private server?: HTTPServer;
  private connections: Map<string, ConnectionInfo> = new Map();
  private connectionCounter: number = 0;
  
  constructor(
    config: HTTPTransportConfig,
    events: TransportEvents = {}
  ) {
    super("http", TransportType.HTTP, config, events);
    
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
        }, this.config.timeout || 10000);
        
        this.server!.listen(httpConfig.port, httpConfig.host || '0.0.0.0', () => {
          clearTimeout(timeout);
          resolve();
        });
        
        this.server!.once('error', (error) => {
          clearTimeout(timeout);
          reject(error);
        });
      });
      
      this.markStarted();
      
      this.log(LogLevel.INFO, `HTTP transport started on ${httpConfig.host || '0.0.0.0'}:${httpConfig.port}`);
      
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
          }, this.config.timeout || 5000);
          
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
      
      this.log(LogLevel.INFO, "HTTP transport stopped");
      
    } catch (error) {
      this.handleError(error);
    }
  }
  
  public async sendResponse(response: MCPResponse): Promise<void> {
    // HTTP transport sends responses directly in request handlers
    // This method is called by base transport but actual sending happens in route handlers
    this.log(LogLevel.DEBUG, `Response prepared for HTTP transport`, { 
      responseId: response.id,
      hasResult: !!response.result,
      hasError: !!response.error
    });
  }
  
  public async sendNotification(notification: MCPMessage): Promise<void> {
    // HTTP transport doesn't support server-initiated notifications
    // Notifications are typically sent via streaming endpoints or webhooks
    this.log(LogLevel.DEBUG, `Notification prepared for HTTP transport`, { 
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
    this.app.use(express.json({ limit: "2mb" }));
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
      this.log(LogLevel.DEBUG, "CORS enabled", corsOptions);
    }
    
    // Request logging middleware
    if (this.config.logging?.enabled) {
      this.app.use((req, res, next) => {
        const connectionId = this.getConnectionId(req);
        
        this.log(LogLevel.DEBUG, `${req.method} ${req.url}`, {
          connectionId,
          userAgent: req.get('User-Agent'),
          contentType: req.get('Content-Type')
        });
        
        if (this.config.logging?.includeRequestBody && req.body) {
          this.log(LogLevel.DEBUG, `Request body: ${JSON.stringify(req.body)}`, { connectionId });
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
          res.setHeader('Keep-Alive', 'timeout=30');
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
          this.log(LogLevel.DEBUG, "Notification processed, sending 204", { connectionId });
          return res.status(204).send();
        }
        
        // Send JSON-RPC response
        this.stats.messagesSent++;
        
        if (this.config.logging?.enabled && this.config.logging.includeResponseBody) {
          this.log(LogLevel.DEBUG, `Response: ${JSON.stringify(response)}`, { connectionId });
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
        res.status(404).json({ error: 'Streaming not enabled' });
        return;
      }
      
      const connectionId = this.getConnectionId(req);
      
      // Set up Server-Sent Events
      res.writeHead(200, {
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
    // Generate unique connection ID based on request
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    const userAgent = req.get('User-Agent') || 'unknown';
    return `http-${++this.connectionCounter}-${ip}-${Date.now()}`;
  }
  
  private trackConnection(req: Request, connectionId: string): void {
    if (!this.connections.has(connectionId)) {
      const connectionInfo: ConnectionInfo = {
        id: connectionId,
        type: TransportType.HTTP,
        connectedAt: new Date(),
        lastActivity: new Date(),
        metadata: {
          ip: req.ip || req.connection.remoteAddress,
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
    let code = -32000; // Server error
    
    if (error instanceof TransportError) {
      switch (error.type) {
        case TransportErrorType.INVALID_MESSAGE:
          code = -32700; // Parse error
          break;
        case TransportErrorType.CONFIGURATION_ERROR:
          code = -32601; // Method not found
          break;
        case TransportErrorType.TIMEOUT:
          code = -32603; // Internal error
          break;
      }
    }
    
    const errorResponse = this.createErrorResponse(
      req.body?.id || null,
      code,
      message
    );
    
    res.status(200).json(errorResponse);
  }
}