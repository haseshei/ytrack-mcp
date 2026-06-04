// Stdio transport implementation for Kiro integration

import {
  StdioTransportConfig,
  TransportType,
  TransportEvents,
  MCPMessage,
  MCPResponse,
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
  // Serialises async processMessage calls so concurrent data events never
  // interleave their async work on the shared buffer (fix for GitHub issue #7).
  private pendingProcessing: Promise<void> = Promise.resolve();
  // Bound reference kept so stop() can remove only this transport's handler
  // rather than wiping all SIGINT/SIGTERM/SIGHUP listeners (fix for issue #6).
  private readonly boundHandleTermination: () => void;

  constructor(
    config: StdioTransportConfig,
    events: TransportEvents = {},
    logger?: Logger
  ) {
    super("stdio", TransportType.STDIO, config, events, logger);

    this.encoding = config.encoding || 'utf8';
    this.bufferSize = config.bufferSize || BUFFER_SIZES.STDIO_DEFAULT;
    this.boundHandleTermination = this.handleTermination.bind(this);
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
      
      // Set up process termination handlers.
      // NOTE: mcp-multi-transport-server.ts also registers SIGINT/SIGTERM/SIGHUP
      // handlers on the process for its own graceful shutdown path.  Both sets of
      // handlers are intentional: the server-level handler drives the full shutdown
      // sequence (stop all transports, then exit), while this transport-level
      // handler is a safety net that fires when the transport is used standalone.
      process.on('SIGINT', this.boundHandleTermination);
      process.on('SIGTERM', this.boundHandleTermination);
      process.on('SIGHUP', this.boundHandleTermination);
      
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

      // Remove only this transport's own signal handlers so that other components
      // (e.g. mcp-multi-transport-server.ts) retain their own handlers.
      process.removeListener('SIGINT', this.boundHandleTermination);
      process.removeListener('SIGTERM', this.boundHandleTermination);
      process.removeListener('SIGHUP', this.boundHandleTermination);
      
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
  
  // Synchronous handler: buffer manipulation and line-splitting are done inline
  // (no suspension points) so concurrent data events cannot interleave changes
  // to this.buffer.  Async work (processMessage) is serialised through the
  // pendingProcessing promise chain (fix for GitHub issue #7).
  private handleStdinData(chunk: string): void {
    // Accumulate incoming data in buffer since stdin may deliver data in chunks.
    // A single JSON message might arrive across multiple data events.
    this.buffer += chunk;

    // Buffer overflow protection: prevent memory exhaustion from malicious or
    // malformed input.  If a client sends data without newlines, the buffer
    // would grow indefinitely.  Default limit is 1 MB (BUFFER_SIZES.STDIO_DEFAULT).
    if (this.buffer.length > this.bufferSize) {
      this.handleError(
        new TransportError(
          `Buffer overflow: exceeded maximum size of ${this.bufferSize} bytes`,
          TransportErrorType.INVALID_MESSAGE,
          this.name
        ),
        "stdio-main"
      );
      this.buffer = "";
      return;
    }

    // Extract all complete newline-delimited JSON messages from the buffer.
    // The MCP protocol uses NDJSON: each message is one JSON object per line.
    const lines: string[] = [];
    let newlineIndex: number;
    while ((newlineIndex = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, newlineIndex).trim();
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line) {
        lines.push(line);
      }
    }
    // After the loop, buffer contains any incomplete message waiting for more data.

    if (lines.length > 0) {
      // Chain the async processing so messages are processed in order and
      // errors are routed to handleError rather than becoming unhandled rejections.
      this.pendingProcessing = this.pendingProcessing
        .then(() => lines.reduce(
          (p: Promise<void>, l: string) => p.then(() => this.processMessage(l)),
          Promise.resolve()
        ))
        .catch(err => this.handleError(err, 'stdio-main'));
    }
  }
  
  private async processMessage(messageText: string): Promise<void> {
    // Keep message in outer scope so the catch block can use its id.
    let message: MCPMessage | null = null;
    let errorCode: number = JSONRPC_ERRORS.PARSE_ERROR;

    try {
      try {
        message = JSON.parse(messageText) as MCPMessage;
      } catch (parseError) {
        throw new TransportError(
          `Invalid JSON message: ${parseError instanceof Error ? parseError.message : String(parseError)}`,
          TransportErrorType.INVALID_MESSAGE,
          this.name
        );
      }

      // Wrap the handler with a hard deadline so a stuck tool never blocks the queue.
      errorCode = JSONRPC_ERRORS.INTERNAL_ERROR;
      const deadline = TIMEOUTS.MESSAGE_HANDLER;
      let deadlineId!: ReturnType<typeof setTimeout>;
      const timeoutPromise = new Promise<never>((_, reject) => {
        deadlineId = setTimeout(
          () => reject(new TransportError(
            `Message handler timed out after ${deadline}ms (method: ${message!.method ?? 'unknown'})`,
            TransportErrorType.TIMEOUT,
            this.name
          )),
          deadline
        );
      });

      await Promise.race([
        this.handleMessage(message, "stdio-main").finally(() => clearTimeout(deadlineId)),
        timeoutPromise,
      ]);

    } catch (error) {
      // id: null is correct for parse errors (JSON-RPC 2.0 §5); for handler errors
      // we use the parsed id so the client can correlate the failure.
      try {
        const errorResponse = this.createErrorResponse(
          message?.id ?? null,
          errorCode,
          error instanceof Error ? error.message : String(error)
        );
        await this.sendResponse(errorResponse);
      } catch (responseError) {
        this.handleError(responseError, "stdio-main");
      }
    }
  }
  
  private handleStdinEnd(): void {
    this.logger.info('Stdin ended, shutting down');
    // Await stop() before exiting so in-flight writes and cleanup complete
    // before the process terminates (fix for GitHub issue #6).
    this.stop()
      .catch(error => this.handleError(error, 'stdio-main'))
      .finally(() => process.exit(0));
  }
  
  private handleStdinError(error: Error): void {
    this.handleError(new TransportError(
      `Stdin error: ${error.message}`,
      TransportErrorType.CONNECTION_FAILED,
      this.name
    ), "stdio-main");
  }
  
  private handleTermination(): void {
    this.logger.info('Received termination signal, shutting down stdio transport');
    // Await stop() before exiting so in-flight writes and cleanup complete
    // before the process terminates (fix for GitHub issue #6).
    this.stop()
      .catch(error => this.handleError(error, 'stdio-main'))
      .finally(() => process.exit(0));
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