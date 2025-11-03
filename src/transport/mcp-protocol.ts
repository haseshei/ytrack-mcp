// Shared MCP protocol layer that works with all transports

import { 
  MCPMessage, 
  MCPResponse, 
  MessageHandler,
  LogLevel,
  TransportError,
  TransportErrorType
} from "./interfaces.js";
import { getToolsObject, getMcpSchemas } from "../tools/index.js";
import { listResource, readResource } from "../resources.js";
import { 
  MCPError, 
  ErrorType, 
  JSONRPCErrorCode,
  ParameterValidator,
  YouTrackErrorHandler
} from "../error-handling.js";

// MCP Protocol handler that processes messages according to MCP specification
export class MCPProtocolHandler {
  private tools = getToolsObject();
  private toolSchemas = getMcpSchemas();
  private notificationHandlers: Array<(notification: any) => void> = [];
  
  constructor() {
    this.log(LogLevel.INFO, "MCP Protocol Handler initialized");
  }
  
  // Register notification handler for tools/list_changed events
  public onNotification(handler: (notification: any) => void): void {
    this.notificationHandlers.push(handler);
  }
  
  // Emit tools/list_changed notification when tool registry changes
  public emitToolsListChanged(): void {
    const notification = {
      jsonrpc: "2.0",
      method: "notifications/tools/list_changed",
      params: {}
    };
    
    this.log(LogLevel.INFO, "Emitting tools/list_changed notification");
    
    for (const handler of this.notificationHandlers) {
      try {
        handler(notification);
      } catch (error) {
        this.log(LogLevel.ERROR, `Error in notification handler: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  
  // Refresh tool registry and emit change notification
  public refreshToolRegistry(): void {
    this.tools = getToolsObject();
    this.toolSchemas = getMcpSchemas();
    this.emitToolsListChanged();
    this.log(LogLevel.INFO, "Tool registry refreshed");
  }
  
  // Main message handler that processes all MCP requests
  public async handleMessage(message: MCPMessage): Promise<MCPResponse> {
    try {
      const { jsonrpc, id, method, params } = message;
      
      // Validate JSON-RPC format
      if (jsonrpc !== "2.0") {
        return this.createErrorResponse(
          id || null,
          JSONRPCErrorCode.INVALID_REQUEST,
          `Invalid jsonrpc version: ${jsonrpc}, expected: 2.0`
        );
      }
      
      if (!method || typeof method !== 'string') {
        return this.createErrorResponse(
          id || null,
          JSONRPCErrorCode.INVALID_REQUEST,
          "Missing or invalid method field"
        );
      }
      
      this.log(LogLevel.DEBUG, `Processing MCP request: ${method}`, { id, hasParams: !!params });
      
      // Route to appropriate handler based on method
      const result = await this.routeMessage(method, params, id);
      
      // Handle notifications (no response needed)
      if (id === undefined) {
        this.log(LogLevel.DEBUG, `Processed notification: ${method}`);
        return { jsonrpc: "2.0" } as MCPResponse; // Special marker for notifications
      }
      
      return {
        jsonrpc: "2.0",
        id,
        result
      };
      
    } catch (error) {
      this.log(LogLevel.ERROR, `Error processing MCP message: ${error instanceof Error ? error.message : String(error)}`);
      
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
        JSONRPCErrorCode.INTERNAL_ERROR,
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
        this.log(LogLevel.DEBUG, "Client initialization complete");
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
    this.log(LogLevel.INFO, "Handling initialize request", { 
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
    const limit = params?.limit || 100;
    
    this.log(LogLevel.DEBUG, `Listing tools`, { cursor, limit });
    
    const toolEntries = Object.values(this.toolSchemas);
    
    // Verify tool count is exactly 11 (consolidated tools requirement)
    if (toolEntries.length !== 11) {
      this.log(LogLevel.WARN, `Expected exactly 11 tools, but found ${toolEntries.length}`, {
        toolNames: toolEntries.map(t => t.name)
      });
    }
    
    // Handle pagination if cursor is provided
    let startIndex = 0;
    if (cursor) {
      const cursorIndex = parseInt(cursor, 10);
      if (!isNaN(cursorIndex)) {
        startIndex = cursorIndex;
      }
    }
    
    const endIndex = Math.min(startIndex + limit, toolEntries.length);
    const paginatedTools = toolEntries.slice(startIndex, endIndex);
    
    // Validate ChatGPT-specific metadata in tool descriptors
    for (const tool of paginatedTools) {
      if (!tool._meta) {
        this.log(LogLevel.WARN, `Tool ${tool.name} missing _meta field for ChatGPT compatibility`);
      } else {
        // Validate OpenAI-specific metadata fields
        const requiredOpenAIFields = [
          "openai/toolInvocation/invoking",
          "openai/toolInvocation/invoked"
        ];
        
        for (const field of requiredOpenAIFields) {
          if (!tool._meta || !(field in tool._meta) || !tool._meta[field as keyof typeof tool._meta]) {
            this.log(LogLevel.WARN, `Tool ${tool.name} missing required OpenAI metadata field: ${field}`);
          }
        }
      }
      
      // Validate MCP annotations
      if (!tool.annotations) {
        this.log(LogLevel.WARN, `Tool ${tool.name} missing MCP annotations`);
      }
    }
    
    const result: any = {
      tools: paginatedTools
    };
    
    // Add nextCursor if there are more tools (pagination support)
    if (endIndex < toolEntries.length) {
      result.nextCursor = endIndex.toString();
    }
    
    this.log(LogLevel.INFO, `Listed ${paginatedTools.length} tools (${startIndex}-${endIndex} of ${toolEntries.length})`);
    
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
      this.log(LogLevel.DEBUG, `ChatGPT metadata received`, { toolName: name, meta: _meta });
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
      this.log(LogLevel.DEBUG, `Calling tool: ${name}`, { args });
      
      const result = await this.invokeTool(name, args);
      
      this.log(LogLevel.DEBUG, `Tool ${name} completed successfully`);
      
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
  
  private async handleResourcesList(params: any): Promise<any> {
    const uri = params?.uri as string | undefined;
    const [kind, relRaw] = (uri ?? "repo:///").split("://");
    const rel = (relRaw ?? "/").replace(/^\/*/, "/");
    
    if (kind !== "repo" && kind !== "docs") {
      throw new MCPError(
        `Unknown resource kind: ${kind}`,
        ErrorType.PARAMETER_ERROR,
        {
          code: "INVALID_RESOURCE_KIND",
          details: { kind, validKinds: ["repo", "docs"] },
          suggestions: ["Use 'repo://' or 'docs://' as the resource URI scheme"]
        }
      );
    }
    
    const listing = listResource(kind as "repo" | "docs", rel);
    
    return {
      resources: listing.map((e) => ({
        uri: `${kind}://${rel}${rel.endsWith("/") ? "" : "/"}${e.name}`,
        mimeType: e.type === "dir" ? "application/vnd.directory" : "text/plain",
        name: e.name,
      }))
    };
  }
  
  private async handleResourcesRead(params: any): Promise<any> {
    const uri = params?.uri;
    if (!uri) {
      throw new MCPError(
        "Missing uri parameter for resources/read",
        ErrorType.PARAMETER_ERROR,
        {
          code: "MISSING_URI",
          details: { params },
          suggestions: ["Provide the 'uri' parameter with the resource URI to read"]
        }
      );
    }
    
    const [kind, relRaw] = uri.split("://");
    if (kind !== "repo" && kind !== "docs" && kind !== "ui") {
      throw new MCPError(
        `Unknown resource kind: ${kind}`,
        ErrorType.PARAMETER_ERROR,
        {
          code: "INVALID_RESOURCE_KIND",
          details: { kind, validKinds: ["repo", "docs", "ui"] },
          suggestions: ["Use 'repo://', 'docs://', or 'ui://' as the resource URI scheme"]
        }
      );
    }
    
    let content: string;
    if (kind === "ui") {
      // Handle UI resource requests - return basic UI metadata
      content = JSON.stringify({
        name: "YouTrack MCP Server",
        version: "1.0.0",
        description: "MCP server for YouTrack integration",
        capabilities: ["issues", "projects", "time_tracking", "comments"]
      });
    } else {
      content = readResource(kind as "repo" | "docs", relRaw);
    }
    
    return {
      contents: [{ 
        uri, 
        mimeType: "text/plain", 
        text: content 
      }]
    };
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
      'resources/list',
      'resources/read',
      'notifications/initialized'
    ];
  }
  
  private mapMCPErrorToJSONRPC(errorType: ErrorType): JSONRPCErrorCode {
    switch (errorType) {
      case ErrorType.TOOL_NOT_FOUND:
        return JSONRPCErrorCode.METHOD_NOT_FOUND;
      case ErrorType.PARAMETER_ERROR:
      case ErrorType.VALIDATION_ERROR:
        return JSONRPCErrorCode.INVALID_PARAMS;
      case ErrorType.AUTHENTICATION_ERROR:
      case ErrorType.PERMISSION_ERROR:
        return JSONRPCErrorCode.SERVER_ERROR;
      case ErrorType.YOUTRACK_API_ERROR:
      case ErrorType.NETWORK_ERROR:
      case ErrorType.TOOL_EXECUTION_ERROR:
        return JSONRPCErrorCode.INTERNAL_ERROR;
      default:
        return JSONRPCErrorCode.SERVER_ERROR;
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
  
  private log(level: LogLevel, message: string, metadata?: Record<string, any>): void {
    const timestamp = new Date().toISOString();
    
    // Use console.error for server-side logging (doesn't interfere with stdio)
    console.error(`[${timestamp}] [${level.toUpperCase()}] [MCPProtocol] ${message}`, 
      metadata ? JSON.stringify(metadata) : '');
  }
}