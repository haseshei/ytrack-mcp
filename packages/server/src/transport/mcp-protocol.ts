// Shared MCP protocol layer that works with all transports

import { 
  MCPMessage, 
  MCPResponse, 
  MessageHandler,
  LogLevel,
  TransportError,
  TransportErrorType
} from "./interfaces.js";
import { 
  MCPError, 
  ErrorType, 
  JSONRPCErrorCode,
  ParameterValidator,
  YouTrackErrorHandler
} from "../error-handling.js";
import { LIMITS, JSONRPC_ERRORS } from "../config/index.js";
import { Logger } from "../logging/logger.js";

/**
 * Tool registry interface for dependency injection.
 * Provides access to registered tools and their schemas.
 */
export interface ToolRegistry {
  /**
   * Get the tools object containing all registered tool handlers.
   * @returns Record mapping tool names to tool implementations
   */
  getToolsObject(): Record<string, any>;

  /**
   * Get MCP schemas for all registered tools.
   * @returns Record mapping tool names to their MCP descriptors
   */
  getMcpSchemas(): Record<string, any>;
}

/**
 * Dependencies required by the MCP Protocol Handler.
 * Enables dependency injection for better testability.
 */
export interface MCPProtocolHandlerDependencies {
  /** Tool registry providing access to registered tools */
  toolRegistry: ToolRegistry;
  /** Logger for structured logging */
  logger: Logger;
}

// MCP Protocol handler that processes messages according to MCP specification
export class MCPProtocolHandler {
  private tools: Record<string, any>;
  private toolSchemas: Record<string, any>;
  private notificationHandlers: Array<(notification: any) => void> = [];
  private logger: Logger;
  
  /**
   * Creates a new MCP Protocol Handler with injected dependencies.
   * 
   * @param dependencies - The dependencies required by the protocol handler
   */
  constructor(dependencies: MCPProtocolHandlerDependencies) {
    this.logger = dependencies.logger;
    this.tools = dependencies.toolRegistry.getToolsObject();
    this.toolSchemas = dependencies.toolRegistry.getMcpSchemas();
    
    this.logger.info("MCP Protocol Handler initialized");
  }
  
  /**
   * Register a notification handler for tools/list_changed events.
   * 
   * Handlers will be called when the tool registry changes and a notification
   * needs to be sent to connected clients.
   * 
   * @param handler - Callback function to handle notifications
   * 
   * @example
   * ```typescript
   * protocolHandler.onNotification((notification) => {
   *   transport.sendNotification(notification);
   * });
   * ```
   */
  public onNotification(handler: (notification: any) => void): void {
    this.notificationHandlers.push(handler);
  }
  
  /**
   * Emit a tools/list_changed notification to all registered handlers.
   * 
   * This should be called whenever the tool registry is updated to notify
   * clients that they should refresh their tool list.
   * 
   * @example
   * ```typescript
   * protocolHandler.emitToolsListChanged();
   * ```
   */
  public emitToolsListChanged(): void {
    const notification = {
      jsonrpc: "2.0",
      method: "notifications/tools/list_changed",
      params: {}
    };
    
    this.logger.info("Emitting tools/list_changed notification");
    
    for (const handler of this.notificationHandlers) {
      try {
        handler(notification);
      } catch (error) {
        this.logger.error(`Error in notification handler: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  
  /**
   * Refresh the tool registry with new tools and emit a change notification.
   * 
   * This updates the internal tool cache and notifies all connected clients
   * that the tool list has changed.
   * 
   * @param toolRegistry - The updated tool registry
   * 
   * @example
   * ```typescript
   * const newRegistry = createUpdatedRegistry();
   * protocolHandler.refreshToolRegistry(newRegistry);
   * ```
   */
  public refreshToolRegistry(toolRegistry: ToolRegistry): void {
    this.tools = toolRegistry.getToolsObject();
    this.toolSchemas = toolRegistry.getMcpSchemas();
    this.emitToolsListChanged();
    this.logger.info("Tool registry refreshed");
  }
  
  /**
   * Main message handler that processes all MCP protocol requests.
   * 
   * This is the entry point for all MCP messages. It validates the message format,
   * routes to the appropriate handler, and returns a properly formatted MCP response.
   * 
   * @param message - The MCP message to process
   * @returns A promise resolving to an MCP response
   * 
   * @throws {MCPError} If the message is invalid or processing fails
   * 
   * @example
   * ```typescript
   * const response = await protocolHandler.handleMessage({
   *   jsonrpc: "2.0",
   *   id: 1,
   *   method: "tools/list",
   *   params: {}
   * });
   * ```
   */
  public async handleMessage(message: MCPMessage): Promise<MCPResponse> {
    try {
      // Add null check for message object
      if (!message || typeof message !== 'object') {
        return this.createErrorResponse(
          null,
          JSONRPC_ERRORS.INVALID_REQUEST,
          "Invalid message format: must be an object"
        );
      }
      
      const { jsonrpc, id, method, params } = message;
      
      // Validate JSON-RPC format
      if (jsonrpc !== "2.0") {
        return this.createErrorResponse(
          id || null,
          JSONRPC_ERRORS.INVALID_REQUEST,
          `Invalid jsonrpc version: ${jsonrpc}, expected: 2.0`
        );
      }
      
      if (!method || typeof method !== 'string') {
        return this.createErrorResponse(
          id || null,
          JSONRPC_ERRORS.INVALID_REQUEST,
          "Missing or invalid method field"
        );
      }
      
      this.logger.debug(`Processing MCP request: ${method}`, { id, hasParams: !!params });
      
      // Route to appropriate handler based on method
      const result = await this.routeMessage(method, params, id);
      
      // Handle notifications (no response needed)
      if (id === undefined) {
        this.logger.debug(`Processed notification: ${method}`);
        return { jsonrpc: "2.0", result: null } as MCPResponse; // Special marker for notifications
      }
      
      return {
        jsonrpc: "2.0",
        id,
        result
      };
      
    } catch (error) {
      this.logger.error(`Error processing MCP message: ${error instanceof Error ? error.message : String(error)}`);
      
      // Handle MCP errors
      if (error instanceof MCPError) {
        return this.createErrorResponse(
          message.id || null,
          this.mapMCPErrorToJSONRPC(error.type),
          error.message,
          {
            type: error.type,
            code: error.code,
            details: error.details,
            suggestions: error.suggestions
          }
        );
      }
      
      // Handle other errors
      return this.createErrorResponse(
        message.id || null,
        JSONRPC_ERRORS.INTERNAL_ERROR,
        error instanceof Error ? error.message : String(error)
      );
    }
  }
  
  private async routeMessage(method: string, params: any, id?: number | string | null): Promise<any> {
    // Normalize method name (accept both slash and dot notation)
    const normalizedMethod = method.replace(/\./g, '/');
    
    switch (normalizedMethod) {
      case 'initialize':
        return this.handleInitialize(params);
        
      case 'capabilities/list':
        return this.handleCapabilitiesList();
        
      case 'tools/list':
        return this.handleToolsList(params);
        
      case 'tools/call':
        return this.handleToolsCall(params);
        
      case 'notifications/initialized':
        // This is a notification from the client that initialization is complete
        this.logger.debug("Client initialization complete");
        return null; // No response for notifications
        
      default:
        throw new MCPError(
          `Method not found: ${method}`,
          ErrorType.TOOL_NOT_FOUND,
          {
            code: "METHOD_NOT_FOUND",
            details: { method, availableMethods: this.getAvailableMethods() },
            suggestions: [
              "Check the method name spelling",
              "Use one of the supported MCP methods",
              `Available methods: ${this.getAvailableMethods().join(', ')}`
            ]
          }
        );
    }
  }
  
  private async handleInitialize(params: any): Promise<any> {
    this.logger.info("Handling initialize request", { 
      clientInfo: params?.clientInfo,
      protocolVersion: params?.protocolVersion 
    });
    
    // MCP capabilities declaration with tools.listChanged: true
    return {
      protocolVersion: "2025-06-18",
      capabilities: {
        tools: {
          listChanged: true  // Enable tools/list_changed notifications
        }
      },
      serverInfo: {
        name: "youtrack-mcp",
        version: "0.1.0"
      }
    };
  }
  
  private async handleCapabilitiesList(): Promise<any> {
    // MCP capabilities declaration with tools.listChanged: true
    return {
      capabilities: {
        tools: {
          listChanged: true  // Enable tools/list_changed notifications
        },
        resources: {}
      }
    };
  }
  
  private async handleToolsList(params: any): Promise<any> {
    const cursor = params?.cursor;
    const limit = params?.limit || LIMITS.TOOLS_LIST_PAGE_SIZE;
    
    this.logger.debug(`Listing tools`, { cursor, limit });
    
    const toolEntries = Object.values(this.toolSchemas);
    
    // Add array length check before accessing toolEntries[0]
    if (toolEntries.length === 0) {
      this.logger.warn("No tools registered in the tool registry");
      return {
        tools: []
      };
    }
    
    // Log tool count for monitoring
    this.logger.debug(`Found ${toolEntries.length} registered tools`, {
      toolNames: toolEntries.map(t => t?.name).filter(Boolean)
    });
    
    // Pagination logic: MCP protocol supports cursor-based pagination for large tool lists
    // The cursor is a string representation of the starting index for the next page
    // This allows clients to fetch tools in chunks rather than all at once
    //
    // Example pagination flow:
    // 1. Client requests tools/list with no cursor → returns tools 0-99, nextCursor="100"
    // 2. Client requests tools/list with cursor="100" → returns tools 100-199, nextCursor="200"
    // 3. Client requests tools/list with cursor="200" → returns tools 200-250, no nextCursor (end)
    let startIndex = 0;
    if (cursor) {
      const cursorIndex = parseInt(cursor, 10);
      
      // Validate cursor value with comprehensive checks:
      // 1. Must be a valid number (not NaN)
      // 2. Must be non-negative (no negative indices)
      // 3. Must be within bounds (less than total tool count)
      if (!isNaN(cursorIndex) && cursorIndex >= 0 && cursorIndex < toolEntries.length) {
        // Valid cursor - use it as the starting index
        startIndex = cursorIndex;
      } else if (!isNaN(cursorIndex) && cursorIndex < 0) {
        // Negative index is invalid - log warning and start from beginning
        this.logger.warn(`Invalid cursor value: ${cursor} (negative index not allowed)`);
      } else if (!isNaN(cursorIndex) && cursorIndex >= toolEntries.length) {
        // Cursor beyond end of list - log warning and start from beginning
        this.logger.warn(`Invalid cursor value: ${cursor} (exceeds tool count ${toolEntries.length})`);
      } else {
        // Non-numeric cursor - log warning and start from beginning
        this.logger.warn(`Invalid cursor format: ${cursor} (expected numeric value)`);
      }
    }
    
    // Calculate the end index for this page
    // Use Math.min to ensure we don't go past the end of the array
    const endIndex = Math.min(startIndex + limit, toolEntries.length);
    
    // Extract the tools for this page using array slicing
    const paginatedTools = toolEntries.slice(startIndex, endIndex);
    
    // Validate ChatGPT-specific metadata in tool descriptors with null checks
    for (const tool of paginatedTools) {
      // Add validation for tool._meta before accessing properties
      if (!tool || !tool._meta) {
        this.logger.warn(`Tool ${tool?.name || 'unknown'} missing _meta field for ChatGPT compatibility`);
      } else {
        // Validate OpenAI-specific metadata fields
        const requiredOpenAIFields = [
          "openai/toolInvocation/invoking",
          "openai/toolInvocation/invoked"
        ];
        
        for (const field of requiredOpenAIFields) {
          if (!tool._meta || !(field in tool._meta) || !tool._meta[field as keyof typeof tool._meta]) {
            this.logger.warn(`Tool ${tool.name} missing required OpenAI metadata field: ${field}`);
          }
        }
      }
      
      // Add validation for tool.annotations before accessing properties
      if (!tool || !tool.annotations) {
        this.logger.warn(`Tool ${tool?.name || 'unknown'} missing MCP annotations`);
      }
    }
    
    const result: any = {
      tools: paginatedTools
    };
    
    // Include nextCursor only if there are more tools to fetch
    // The cursor value is the index where the next page should start
    // If we've reached the end (endIndex >= toolEntries.length), no cursor is included
    if (endIndex < toolEntries.length) {
      result.nextCursor = endIndex.toString();
    }
    
    this.logger.info(`Listed ${paginatedTools.length} tools (${startIndex}-${endIndex} of ${toolEntries.length})`);
    
    return result;
  }
  
  private async handleToolsCall(params: any): Promise<any> {
    const { name, arguments: args, _meta } = params || {};
    
    if (!name) {
      throw new MCPError(
        "Missing tool name in tools/call request",
        ErrorType.PARAMETER_ERROR,
        {
          code: "MISSING_TOOL_NAME",
          details: { params },
          suggestions: ["Provide the 'name' parameter with the tool name to call"]
        }
      );
    }
    
    // Log ChatGPT metadata if present
    if (_meta) {
      this.logger.debug(`ChatGPT metadata received`, { toolName: name, meta: _meta });
    }
    
    if (!this.isToolName(name)) {
      throw new MCPError(
        `Unknown tool: ${name}`,
        ErrorType.TOOL_NOT_FOUND,
        {
          code: "TOOL_NOT_FOUND",
          details: { 
            requestedTool: name,
            availableTools: Object.keys(this.tools)
          },
          suggestions: [
            "Check the tool name spelling",
            "Use tools/list to see available tools",
            `Available tools: ${Object.keys(this.tools).join(', ')}`
          ]
        }
      );
    }
    
    // Validate arguments exist
    if (args === undefined || args === null) {
      throw new MCPError(
        "Missing arguments for tool call",
        ErrorType.PARAMETER_ERROR,
        {
          code: "MISSING_ARGUMENTS",
          details: { toolName: name },
          suggestions: ["Provide arguments object, even if empty: {}"],
          toolName: name
        }
      );
    }
    
    try {
      this.logger.debug(`Calling tool: ${name}`, { args });
      
      const result = await this.invokeTool(name, args);
      
      this.logger.debug(`Tool ${name} completed successfully`);
      
      return result;
      
    } catch (error) {
      // Handle MCP errors
      if (error instanceof MCPError) {
        throw error;
      }
      
      // Handle other errors through YouTrack error handler
      const mcpError = YouTrackErrorHandler.handleYouTrackError(error, name);
      throw mcpError;
    }
  }
  
  private isToolName(name: string): name is keyof typeof this.tools {
    return name in this.tools;
  }
  
  private async invokeTool(name: keyof typeof this.tools, args: unknown) {
    const tool = this.tools[name];
    const parsed = tool.input.parse(args);
    // Use the wrapped handler that includes MCP response transformation
    return tool.handler(parsed as never);
  }
  
  private getAvailableMethods(): string[] {
    return [
      'initialize',
      'capabilities/list',
      'tools/list',
      'tools/call',
      'notifications/initialized'
    ];
  }
  
  private mapMCPErrorToJSONRPC(errorType: ErrorType): JSONRPCErrorCode {
    switch (errorType) {
      case ErrorType.TOOL_NOT_FOUND:
        return JSONRPC_ERRORS.METHOD_NOT_FOUND;
      case ErrorType.PARAMETER_ERROR:
      case ErrorType.VALIDATION_ERROR:
        return JSONRPC_ERRORS.INVALID_PARAMS;
      case ErrorType.AUTHENTICATION_ERROR:
      case ErrorType.PERMISSION_ERROR:
        return JSONRPC_ERRORS.SERVER_ERROR;
      case ErrorType.YOUTRACK_API_ERROR:
      case ErrorType.NETWORK_ERROR:
      case ErrorType.TOOL_EXECUTION_ERROR:
        return JSONRPC_ERRORS.INTERNAL_ERROR;
      default:
        return JSONRPC_ERRORS.SERVER_ERROR;
    }
  }
  
  private createErrorResponse(
    id: number | string | null,
    code: JSONRPCErrorCode,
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
}