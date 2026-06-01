// Transport layer interfaces for multi-transport MCP server architecture

import { MCPToolResponse } from "../mcp-response.js";

// Base transport interface that all transports must implement
export interface Transport {
  readonly name: string;
  readonly type: TransportType;
  
  // Lifecycle management
  start(): Promise<void>;
  stop(): Promise<void>;
  isRunning(): boolean;
  
  // Message handling
  onMessage(handler: MessageHandler): void;
  sendResponse(response: MCPResponse): Promise<void>;
  sendNotification(notification: MCPMessage): Promise<void>;
  
  // Configuration
  getConfig(): TransportConfig;
  updateConfig(config: Partial<TransportConfig>): void;
}

// Transport types supported by the server
export enum TransportType {
  STDIO = "stdio",
  HTTP = "http",
  WEBSOCKET = "websocket"
}

// Generic message handler function
export type MessageHandler = (message: MCPMessage) => Promise<MCPResponse>;

// MCP message format (JSON-RPC 2.0)
export interface MCPMessage {
  jsonrpc: "2.0";
  id?: number | string | null;
  method: string;
  params?: any;
}

// MCP response format (JSON-RPC 2.0)
export interface MCPResponse {
  jsonrpc: "2.0";
  id?: number | string | null;
  result?: any;
  error?: {
    code: number;
    message: string;
    data?: any;
  };
}

// Base transport configuration
export interface TransportConfig {
  enabled: boolean;
  timeout?: number;
  maxConnections?: number;
  logging?: {
    enabled: boolean;
    level: LogLevel;
    includeRequestBody?: boolean;
    includeResponseBody?: boolean;
  };
}

// Stdio-specific configuration
export interface StdioTransportConfig extends TransportConfig {
  bufferSize?: number;
  encoding?: BufferEncoding;
}

// HTTP-specific configuration
export interface HTTPTransportConfig extends TransportConfig {
  port: number;
  host?: string;
  cors?: {
    enabled: boolean;
    origin?: string | string[];
    methods?: string[];
    allowedHeaders?: string[];
    credentials?: boolean;
  };
  streaming?: {
    enabled: boolean;
    keepAlive?: boolean;
    heartbeatInterval?: number;
  };
  rateLimit?: {
    enabled: boolean;
    windowMs?: number;
    maxRequests?: number;
  };
}

// WebSocket-specific configuration (for future use)
export interface WebSocketTransportConfig extends TransportConfig {
  port: number;
  host?: string;
  pingInterval?: number;
  pongTimeout?: number;
}

// Import LogLevel from logging module to avoid duplication
import { LogLevel } from "../logging/logger.js";
export { LogLevel };

// Transport events for lifecycle management
export interface TransportEvents {
  onStart?: () => void;
  onStop?: () => void;
  onError?: (error: Error) => void;
  onConnection?: (connectionId: string) => void;
  onDisconnection?: (connectionId: string) => void;
  onMessage?: (message: MCPMessage, connectionId?: string) => void;
  onResponse?: (response: MCPResponse, connectionId?: string) => void;
}

// Connection information for multi-client transports
export interface ConnectionInfo {
  id: string;
  type: TransportType;
  connectedAt: Date;
  lastActivity: Date;
  metadata?: Record<string, any>;
}

// Transport statistics for monitoring
export interface TransportStats {
  connectionsTotal: number;
  connectionsActive: number;
  messagesReceived: number;
  messagesSent: number;
  errorsTotal: number;
  uptime: number;
  lastError?: {
    message: string;
    timestamp: Date;
  };
}

// Transport manager interface
export interface TransportManager {
  // Transport registration
  registerTransport(transport: Transport): void;
  unregisterTransport(name: string): void;
  getTransport(name: string): Transport | undefined;
  getAllTransports(): Transport[];
  
  // Lifecycle management
  startAll(): Promise<void>;
  stopAll(): Promise<void>;
  startTransport(name: string): Promise<void>;
  stopTransport(name: string): Promise<void>;
  
  // Status and monitoring
  getActiveTransports(): string[];
  getTransportStats(name: string): TransportStats | undefined;
  getAllStats(): Record<string, TransportStats>;
  
  // Configuration
  updateTransportConfig(name: string, config: Partial<TransportConfig>): void;
  
  // Event handling
  onTransportEvent(event: string, handler: (transportName: string, data?: any) => void): void;
}

// Error types specific to transport layer
export enum TransportErrorType {
  CONNECTION_FAILED = "CONNECTION_FAILED",
  TRANSPORT_NOT_FOUND = "TRANSPORT_NOT_FOUND",
  INVALID_MESSAGE = "INVALID_MESSAGE",
  SEND_FAILED = "SEND_FAILED",
  TIMEOUT = "TIMEOUT",
  CONFIGURATION_ERROR = "CONFIGURATION_ERROR"
}

// Transport-specific error class
export class TransportError extends Error {
  public readonly type: TransportErrorType;
  public readonly transportName: string;
  public readonly connectionId?: string;
  
  constructor(
    message: string,
    type: TransportErrorType,
    transportName: string,
    connectionId?: string
  ) {
    super(message);
    this.name = "TransportError";
    this.type = type;
    this.transportName = transportName;
    this.connectionId = connectionId || undefined;
  }
}