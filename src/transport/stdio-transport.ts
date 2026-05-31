// Stdio transport implementation for Kiro integration

import { 
  StdioTransportConfig, 
  TransportType, 
  TransportEvents,
  MCPMessage,
  MCPResponse,
  LogLevel,
  TransportError,
  TransportErrorType
} from "./interfaces.js";
import { BaseTransport } from "./base-transport.js";
import { TIMEOUTS, BUFFER_SIZES, JSONRPC_ERRORS } from "../config/index.js";
import { Logger } from "../logging/logger.js";

// Stdio transport for JSON-RPC 2.0 over stdin/stdout
export class StdioTransport extends BaseTransport {
  private buffer: string = "";
  private encoding: BufferEncoding;
  private bufferSize: number;
  
  constructor(
    config: StdioTransportConfig,
    events: TransportEvents = {},
    logger?: Logger
  ) {
    super("stdio", TransportType.STDIO, config, events, logger);
    
    this.encoding = config.encoding || 'utf8';
    this.bufferSize = config.bufferSize || BUFFER_SIZES.STDIO_DEFAULT;
  }
  
  public async start(): Promise<void> {
    if (this.running) {
      throw new TransportError(
        "Stdio transport is already running",
        TransportErrorType.CONNECTION_FAILED,
        this.name
      );
    }
    
    try {
      // Set up stdin handling
      process.stdin.setEncoding(this.encoding);
      process.stdin.on('data', this.handleStdinData.bind(this));
      process.stdin.on('end', this.handleStdinEnd.bind(this));
      process.stdin.on('error', this.handleStdinError.bind(this));
      
      // Set up process termination handlers
      process.on('SIGINT', this.handleTermination.bind(this));
      process.on('SIGTERM', this.handleTermination.bind(this));
      process.on('SIGHUP', this.handleTermination.bind(this));
      
      this.markStarted();
      this.onConnection("stdio-main");
      
      this.logger.info("Stdio transport started, listening on stdin");
      
    } catch (error) {
      throw new TransportError(
        `Failed to start stdio transport: ${error instanceof Error ? error.message : String(error)}`,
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
      // Remove event listeners
      process.stdin.removeAllListeners('data');
      process.stdin.removeAllListeners('end');
      process.stdin.removeAllListeners('error');
      
      process.removeAllListeners('SIGINT');
      process.removeAllListeners('SIGTERM');
      process.removeAllListeners('SIGHUP');
      
      this.onDisconnection("stdio-main");
      this.markStopped();
      
      this.logger.info("Stdio transport stopped");
      
    } catch (error) {
      this.handleError(error, "stdio-main");
    }
  }
  
  public async sendResponse(response: MCPResponse): Promise<void> {
    if (!this.running) {
      throw new TransportError(
        "Cannot send response: stdio transport is not running",
        TransportErrorType.SEND_FAILED,
        this.name
      );
    }
    
    try {
      // Handle notifications (no response needed)
      if (response.id === undefined) {
        this.logger.debug("Skipping response for notification");
        return;
      }
      
      const responseText = JSON.stringify(response) + '\n';
      
      // Check if stdout is writable
      if (!process.stdout.writable) {
        throw new TransportError(
          "Cannot write to stdout: stream is not writable",
          TransportErrorType.SEND_FAILED,
          this.name
        );
      }
      
      // Write response to stdout
      const written = process.stdout.write(responseText);
      
      if (!written) {
        // If write returns false, wait for drain event
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new TransportError(
              "Timeout waiting for stdout drain",
              TransportErrorType.TIMEOUT,
              this.name
            ));
          }, this.config.timeout || TIMEOUTS.STDOUT_DRAIN);
          
          process.stdout.once('drain', () => {
            clearTimeout(timeout);
            resolve();
          });
          
          process.stdout.once('error', (error) => {
            clearTimeout(timeout);
            reject(error);
          });
        });
      }
      
      this.logger.debug(`Sent response via stdout`, { 
        responseId: response.id,
        hasResult: !!response.result,
        hasError: !!response.error
      });
      
    } catch (error) {
      throw new TransportError(
        `Failed to send response: ${error instanceof Error ? error.message : String(error)}`,
        TransportErrorType.SEND_FAILED,
        this.name
      );
    }
  }
  
  public async sendNotification(notification: MCPMessage): Promise<void> {
    if (!this.running) {
      throw new TransportError(
        "Cannot send notification: stdio transport is not running",
        TransportErrorType.SEND_FAILED,
        this.name
      );
    }
    
    try {
      const notificationText = JSON.stringify(notification) + '\n';
      
      // Check if stdout is writable
      if (!process.stdout.writable) {
        throw new TransportError(
          "Cannot write to stdout: stream is not writable",
          TransportErrorType.SEND_FAILED,
          this.name
        );
      }
      
      // Write notification to stdout
      const written = process.stdout.write(notificationText);
      
      if (!written) {
        // If write returns false, wait for drain event
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new TransportError(
              "Timeout waiting for stdout drain",
              TransportErrorType.TIMEOUT,
              this.name
            ));
          }, this.config.timeout || TIMEOUTS.STDOUT_DRAIN);
          
          process.stdout.once('drain', () => {
            clearTimeout(timeout);
            resolve();
          });
          
          process.stdout.once('error', (error) => {
            clearTimeout(timeout);
            reject(error);
          });
        });
      }
      
      this.logger.debug(`Sent notification via stdout`, { 
        method: notification.method
      });
      
    } catch (error) {
      throw new TransportError(
        `Failed to send notification: ${error instanceof Error ? error.message : String(error)}`,
        TransportErrorType.SEND_FAILED,
        this.name
      );
    }
  }
  
  private async handleStdinData(chunk: string): Promise<void> {
    try {
      // Accumulate incoming data in buffer since stdin may deliver data in chunks
      // A single JSON message might arrive across multiple data events
      this.buffer += chunk;
      
      // Buffer overflow protection: prevent memory exhaustion from malicious or malformed input
      // If a client sends data without newlines, the buffer would grow indefinitely
      // Default limit is 1MB (BUFFER_SIZES.STDIO_DEFAULT), configurable up to 10MB
      if (this.buffer.length > this.bufferSize) {
        throw new TransportError(
          `Buffer overflow: exceeded maximum size of ${this.bufferSize} bytes`,
          TransportErrorType.INVALID_MESSAGE,
          this.name
        );
      }
      
      // Process complete JSON messages (delimited by newlines)
      // The MCP protocol uses newline-delimited JSON (NDJSON) format:
      // - Each message is a complete JSON object on a single line
      // - Messages are separated by newline characters (\n)
      // - We process all complete messages in the buffer, leaving incomplete ones for the next chunk
      let newlineIndex: number;
      while ((newlineIndex = this.buffer.indexOf('\n')) !== -1) {
        // Extract one complete message (everything before the newline)
        const line = this.buffer.slice(0, newlineIndex).trim();
        
        // Remove the processed message from the buffer (including the newline)
        // This leaves any incomplete message at the start of the buffer for the next iteration
        this.buffer = this.buffer.slice(newlineIndex + 1);
        
        // Process non-empty lines (skip blank lines)
        // await ensures messages are processed sequentially, preserving JSON-RPC ordering
        if (line) {
          await this.processMessage(line);
        }
      }
      // After the loop, buffer contains any incomplete message waiting for more data
      
    } catch (error) {
      this.handleError(error, "stdio-main");
    }
  }
  
  private async processMessage(messageText: string): Promise<void> {
    try {
      // Parse JSON message
      let message: MCPMessage;
      try {
        message = JSON.parse(messageText);
      } catch (parseError) {
        throw new TransportError(
          `Invalid JSON message: ${parseError instanceof Error ? parseError.message : String(parseError)}`,
          TransportErrorType.INVALID_MESSAGE,
          this.name
        );
      }
      
      // Handle the message through base transport
      await this.handleMessage(message, "stdio-main");
      
    } catch (error) {
      // Send a JSONRPC parse-error response. We cannot re-parse the malformed
      // messageText to extract an id (that's why we're in this catch block),
      // so we use id: null as required by the JSON-RPC 2.0 spec for parse errors.
      try {
        const errorResponse = this.createErrorResponse(
          null,
          JSONRPC_ERRORS.PARSE_ERROR,
          error instanceof Error ? error.message : String(error)
        );
        await this.sendResponse(errorResponse);
      } catch (responseError) {
        this.handleError(responseError, "stdio-main");
      }
    }
  }
  
  private handleStdinEnd(): void {
    this.logger.info("Stdin ended, shutting down stdio transport");
    this.stop().catch(error => this.handleError(error, "stdio-main"));
    
    // Exit process gracefully
    process.exit(0);
  }
  
  private handleStdinError(error: Error): void {
    this.handleError(new TransportError(
      `Stdin error: ${error.message}`,
      TransportErrorType.CONNECTION_FAILED,
      this.name
    ), "stdio-main");
  }
  
  private handleTermination(): void {
    this.logger.info("Received termination signal, shutting down stdio transport");
    this.stop().catch(error => this.handleError(error, "stdio-main"));
    process.exit(0);
  }
  
  // Override sendResponse to handle stdio-specific behavior
  protected async handleMessage(message: MCPMessage, connectionId?: string): Promise<void> {
    try {
      // Handle notifications (no id field) - don't send response
      if (message.id === undefined) {
        this.stats.messagesReceived++;
        
        if (this.config.logging?.enabled && this.config.logging.includeRequestBody) {
          this.logger.debug(`Received notification: ${message.method}`, { connectionId });
        }
        
        // Still call message handler for processing, but don't expect response
        if (this.messageHandler) {
          if (this.events.onMessage) {
            this.events.onMessage(message, connectionId);
          }
          
          // Call handler but ignore response for notifications
          await this.messageHandler(message);
        }
        
        return;
      }
      
      // Handle regular requests with responses
      await super.handleMessage(message, connectionId);
      
    } catch (error) {
      this.handleError(error, connectionId);
    }
  }
}