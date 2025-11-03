// Base transport implementation with common functionality

import { 
  Transport, 
  TransportType, 
  TransportConfig, 
  TransportEvents,
  TransportStats,
  MessageHandler,
  MCPMessage,
  MCPResponse,
  LogLevel,
  TransportError,
  TransportErrorType
} from "./interfaces.js";

// Abstract base class for all transports
export abstract class BaseTransport implements Transport {
  public readonly name: string;
  public readonly type: TransportType;
  
  protected config: TransportConfig;
  protected events: TransportEvents;
  protected messageHandler?: MessageHandler;
  protected running: boolean = false;
  protected stats: TransportStats;
  protected startTime?: Date;
  
  constructor(
    name: string,
    type: TransportType,
    config: TransportConfig,
    events: TransportEvents = {}
  ) {
    this.name = name;
    this.type = type;
    this.config = { ...config };
    this.events = { ...events };
    
    // Initialize stats
    this.stats = {
      connectionsTotal: 0,
      connectionsActive: 0,
      messagesReceived: 0,
      messagesSent: 0,
      errorsTotal: 0,
      uptime: 0
    };
  }
  
  // Abstract methods that must be implemented by concrete transports
  abstract start(): Promise<void>;
  abstract stop(): Promise<void>;
  abstract sendResponse(response: MCPResponse): Promise<void>;
  abstract sendNotification(notification: MCPMessage): Promise<void>;
  
  // Common lifecycle management
  public isRunning(): boolean {
    return this.running;
  }
  
  public getConfig(): TransportConfig {
    return { ...this.config };
  }
  
  public updateConfig(config: Partial<TransportConfig>): void {
    this.config = { ...this.config, ...config };
    this.log(LogLevel.INFO, `Configuration updated for transport ${this.name}`);
  }
  
  public onMessage(handler: MessageHandler): void {
    this.messageHandler = handler;
  }
  
  public getStats(): TransportStats {
    return {
      ...this.stats,
      uptime: this.startTime ? Date.now() - this.startTime.getTime() : 0
    };
  }
  
  // Protected helper methods for concrete implementations
  protected async handleMessage(message: MCPMessage, connectionId?: string): Promise<void> {
    try {
      this.stats.messagesReceived++;
      
      // Log incoming message if enabled
      if (this.config.logging?.enabled && this.config.logging.includeRequestBody) {
        this.log(LogLevel.DEBUG, `Received message: ${JSON.stringify(message)}`, { connectionId });
      }
      
      // Validate message format
      this.validateMessage(message);
      
      // Call registered message handler
      if (!this.messageHandler) {
        throw new TransportError(
          "No message handler registered",
          TransportErrorType.CONFIGURATION_ERROR,
          this.name,
          connectionId
        );
      }
      
      // Trigger onMessage event
      if (this.events.onMessage) {
        this.events.onMessage(message, connectionId);
      }
      
      // Process message and get response
      const response = await this.messageHandler(message);
      
      // Send response back
      await this.sendResponse(response);
      
      this.stats.messagesSent++;
      
      // Log outgoing response if enabled
      if (this.config.logging?.enabled && this.config.logging.includeResponseBody) {
        this.log(LogLevel.DEBUG, `Sent response: ${JSON.stringify(response)}`, { connectionId });
      }
      
      // Trigger onResponse event
      if (this.events.onResponse) {
        this.events.onResponse(response, connectionId);
      }
      
    } catch (error) {
      this.handleError(error, connectionId);
    }
  }
  
  protected validateMessage(message: any): void {
    if (!message || typeof message !== 'object') {
      throw new TransportError(
        "Invalid message format: must be an object",
        TransportErrorType.INVALID_MESSAGE,
        this.name
      );
    }
    
    if (message.jsonrpc !== "2.0") {
      throw new TransportError(
        `Invalid JSON-RPC version: expected "2.0", got "${message.jsonrpc}"`,
        TransportErrorType.INVALID_MESSAGE,
        this.name
      );
    }
    
    if (!message.method || typeof message.method !== 'string') {
      throw new TransportError(
        "Invalid message: missing or invalid method field",
        TransportErrorType.INVALID_MESSAGE,
        this.name
      );
    }
  }
  
  protected handleError(error: any, connectionId?: string): void {
    this.stats.errorsTotal++;
    this.stats.lastError = {
      message: error instanceof Error ? error.message : String(error),
      timestamp: new Date()
    };
    
    const errorMessage = error instanceof Error ? error.message : String(error);
    this.log(LogLevel.ERROR, `Transport error: ${errorMessage}`, { 
      connectionId,
      error: error instanceof Error ? error.stack : undefined
    });
    
    // Trigger onError event
    if (this.events.onError) {
      this.events.onError(error instanceof Error ? error : new Error(String(error)));
    }
  }
  
  protected markStarted(): void {
    this.running = true;
    this.startTime = new Date();
    this.log(LogLevel.INFO, `Transport ${this.name} started`);
    
    if (this.events.onStart) {
      this.events.onStart();
    }
  }
  
  protected markStopped(): void {
    this.running = false;
    this.log(LogLevel.INFO, `Transport ${this.name} stopped`);
    
    if (this.events.onStop) {
      this.events.onStop();
    }
  }
  
  protected onConnection(connectionId: string): void {
    this.stats.connectionsTotal++;
    this.stats.connectionsActive++;
    
    this.log(LogLevel.INFO, `New connection established`, { connectionId });
    
    if (this.events.onConnection) {
      this.events.onConnection(connectionId);
    }
  }
  
  protected onDisconnection(connectionId: string): void {
    this.stats.connectionsActive = Math.max(0, this.stats.connectionsActive - 1);
    
    this.log(LogLevel.INFO, `Connection closed`, { connectionId });
    
    if (this.events.onDisconnection) {
      this.events.onDisconnection(connectionId);
    }
  }
  
  protected log(level: LogLevel, message: string, metadata?: Record<string, any>): void {
    if (!this.config.logging?.enabled) return;
    
    const configLevel = this.config.logging.level || LogLevel.INFO;
    const levels = [LogLevel.ERROR, LogLevel.WARN, LogLevel.INFO, LogLevel.DEBUG];
    
    if (levels.indexOf(level) > levels.indexOf(configLevel)) {
      return; // Skip if log level is too verbose
    }
    
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level,
      transport: this.name,
      message,
      ...metadata
    };
    
    // Use console.error for server-side logging (doesn't interfere with stdio)
    console.error(`[${timestamp}] [${level.toUpperCase()}] [${this.name}] ${message}`, 
      metadata ? JSON.stringify(metadata) : '');
  }
  
  // Utility method to create error responses
  protected createErrorResponse(
    id: number | string | null,
    code: number,
    message: string,
    data?: any
  ): MCPResponse {
    return {
      jsonrpc: "2.0",
      id,
      error: {
        code,
        message,
        data
      }
    };
  }
  
  // Utility method to create success responses
  protected createSuccessResponse(
    id: number | string | null,
    result: any
  ): MCPResponse {
    return {
      jsonrpc: "2.0",
      id,
      result
    };
  }
}