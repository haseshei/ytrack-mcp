// Enhanced error handling system for MCP compliance and ChatGPT optimization

import { MCPToolResponse } from "./mcp-response.js";
import { OUTPUT_SCHEMAS } from "./mcp-response.js";
import { HTTP_STATUS, JSONRPC_ERRORS } from "./config/index.js";

// Error types for different categories of failures
export enum ErrorType {
  VALIDATION_ERROR = "VALIDATION_ERROR",
  TOOL_NOT_FOUND = "TOOL_NOT_FOUND", 
  PARAMETER_ERROR = "PARAMETER_ERROR",
  YOUTRACK_API_ERROR = "YOUTRACK_API_ERROR",
  AUTHENTICATION_ERROR = "AUTHENTICATION_ERROR",
  PERMISSION_ERROR = "PERMISSION_ERROR",
  NETWORK_ERROR = "NETWORK_ERROR",
  SCHEMA_VALIDATION_ERROR = "SCHEMA_VALIDATION_ERROR",
  TOOL_EXECUTION_ERROR = "TOOL_EXECUTION_ERROR",
  JSON_RPC_ERROR = "JSON_RPC_ERROR"
}

// JSON-RPC 2.0 error codes - use JSONRPC_ERRORS from config/constants.ts
// This type alias maintains backward compatibility while using centralized constants
export type JSONRPCErrorCode = typeof JSONRPC_ERRORS[keyof typeof JSONRPC_ERRORS];

// Enhanced error class with structured information
export class MCPError extends Error {
  public readonly type: ErrorType;
  public readonly code?: string;
  public readonly details?: Record<string, any>;
  public readonly suggestions?: string[];
  public readonly toolName?: string;
  public readonly timestamp: string;

  constructor(
    message: string,
    type: ErrorType,
    options: {
      code?: string;
      details?: Record<string, any>;
      suggestions?: string[];
      toolName?: string;
      cause?: Error;
    } = {}
  ) {
    super(message);
    this.name = "MCPError";
    this.type = type;
    this.code = options.code;
    this.details = options.details;
    this.suggestions = options.suggestions;
    this.toolName = options.toolName;
    this.timestamp = new Date().toISOString();
    
    if (options.cause) {
      this.cause = options.cause;
    }
  }

  // Convert to MCP-compliant error response
  toMCPResponse(): MCPToolResponse {
    return {
      content: [{
        type: "text",
        text: this.getHumanReadableMessage()
      }],
      structuredContent: {
        error: this.type,
        code: this.code,
        message: this.message,
        details: this.details,
        suggestions: this.suggestions,
        toolName: this.toolName,
        timestamp: this.timestamp
      },
      isError: true,
      _meta: {
        errorType: this.type,
        errorCode: this.code,
        toolName: this.toolName,
        timestamp: this.timestamp
      }
    };
  }

  // Generate human-readable error message with context
  private getHumanReadableMessage(): string {
    let message = `Error: ${this.message}`;
    
    if (this.toolName) {
      message = `Error in ${this.toolName}: ${this.message}`;
    }
    
    if (this.suggestions && this.suggestions.length > 0) {
      message += `\n\nSuggestions:\n${this.suggestions.map(s => `• ${s}`).join('\n')}`;
    }
    
    if (this.details && Object.keys(this.details).length > 0) {
      const detailsText = Object.entries(this.details)
        .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
        .join(', ');
      message += `\n\nDetails: ${detailsText}`;
    }
    
    return message;
  }
}

// JSON-RPC 2.0 error response format
export interface JSONRPCErrorResponse {
  jsonrpc: "2.0";
  id: number | string | null;
  error: {
    code: JSONRPCErrorCode;
    message: string;
    data?: any;
  };
}

// Parameter validation utilities
export class ParameterValidator {
  
  // Validate required parameters are present
  static validateRequired(params: any, requiredFields: string[], toolName: string): void {
    const missing = requiredFields.filter(field => 
      params[field] === undefined || params[field] === null || params[field] === ""
    );
    
    if (missing.length > 0) {
      throw new MCPError(
        `Missing required parameters: ${missing.join(', ')}`,
        ErrorType.PARAMETER_ERROR,
        {
          code: "MISSING_REQUIRED_PARAMS",
          details: { missing, provided: Object.keys(params) },
          suggestions: [
            `Provide values for: ${missing.join(', ')}`,
            `Check the tool documentation for ${toolName}`
          ],
          toolName
        }
      );
    }
  }

  // Validate parameter types and constraints
  static validateParameterConstraints(
    params: any, 
    constraints: Record<string, any>, 
    toolName: string
  ): void {
    for (const [paramName, value] of Object.entries(params)) {
      const constraint = constraints[paramName];
      if (!constraint) continue;

      // Type validation with proper array handling
      if (constraint.type) {
        let actualType: string = typeof value;
        let isValidType = false;
        
        if (constraint.type === 'array') {
          isValidType = Array.isArray(value);
          actualType = Array.isArray(value) ? 'array' : typeof value;
        } else {
          isValidType = typeof value === constraint.type;
        }
        
        if (!isValidType) {
          throw new MCPError(
            `Parameter '${paramName}' must be of type ${constraint.type}, got ${actualType}`,
            ErrorType.PARAMETER_ERROR,
            {
              code: "INVALID_PARAMETER_TYPE",
              details: { 
                parameter: paramName, 
                expected: constraint.type, 
                actual: actualType,
                value 
              },
              suggestions: [
                `Convert '${paramName}' to ${constraint.type}`,
                `Check the parameter format in the tool documentation`
              ],
              toolName
            }
          );
        }
      }

      // Range validation for numbers
      if (typeof value === 'number') {
        if (constraint.minimum !== undefined && value < constraint.minimum) {
          throw new MCPError(
            `Parameter '${paramName}' must be at least ${constraint.minimum}, got ${value}`,
            ErrorType.PARAMETER_ERROR,
            {
              code: "PARAMETER_OUT_OF_RANGE",
              details: { parameter: paramName, minimum: constraint.minimum, value },
              suggestions: [`Use a value >= ${constraint.minimum} for '${paramName}'`],
              toolName
            }
          );
        }
        
        if (constraint.maximum !== undefined && value > constraint.maximum) {
          throw new MCPError(
            `Parameter '${paramName}' must be at most ${constraint.maximum}, got ${value}`,
            ErrorType.PARAMETER_ERROR,
            {
              code: "PARAMETER_OUT_OF_RANGE", 
              details: { parameter: paramName, maximum: constraint.maximum, value },
              suggestions: [`Use a value <= ${constraint.maximum} for '${paramName}'`],
              toolName
            }
          );
        }
      }

      // String length validation
      if (typeof value === 'string') {
        if (constraint.maxLength && value.length > constraint.maxLength) {
          throw new MCPError(
            `Parameter '${paramName}' exceeds maximum length of ${constraint.maxLength} characters`,
            ErrorType.PARAMETER_ERROR,
            {
              code: "PARAMETER_TOO_LONG",
              details: { parameter: paramName, maxLength: constraint.maxLength, actualLength: value.length },
              suggestions: [`Shorten '${paramName}' to ${constraint.maxLength} characters or less`],
              toolName
            }
          );
        }
        
        if (constraint.minLength && value.length < constraint.minLength) {
          throw new MCPError(
            `Parameter '${paramName}' is shorter than minimum length of ${constraint.minLength} characters`,
            ErrorType.PARAMETER_ERROR,
            {
              code: "PARAMETER_TOO_SHORT",
              details: { parameter: paramName, minLength: constraint.minLength, actualLength: value.length },
              suggestions: [`Extend '${paramName}' to at least ${constraint.minLength} characters`],
              toolName
            }
          );
        }
        
        if (constraint.pattern && !new RegExp(constraint.pattern).test(value)) {
          throw new MCPError(
            `Parameter '${paramName}' does not match required pattern`,
            ErrorType.PARAMETER_ERROR,
            {
              code: "PARAMETER_PATTERN_MISMATCH",
              details: { parameter: paramName, pattern: constraint.pattern, value },
              suggestions: [`Ensure '${paramName}' matches the required format`],
              toolName
            }
          );
        }
      }

      // Enum validation
      if (constraint.enum && !constraint.enum.includes(value)) {
        throw new MCPError(
          `Parameter '${paramName}' must be one of: ${constraint.enum.join(', ')}`,
          ErrorType.PARAMETER_ERROR,
          {
            code: "INVALID_ENUM_VALUE",
            details: { parameter: paramName, validValues: constraint.enum, value },
            suggestions: [`Use one of these values for '${paramName}': ${constraint.enum.join(', ')}`],
            toolName
          }
        );
      }
    }
  }

  // Validate YouTrack-specific parameters
  static validateYouTrackParams(params: any, toolName: string): void {
    // Issue ID format validation
    if (params.id && typeof params.id === 'string') {
      if (!/^[A-Z][A-Z0-9]*-\d+$/.test(params.id)) {
        throw new MCPError(
          `Invalid issue ID format: '${params.id}'. Expected format: PROJECT-123`,
          ErrorType.PARAMETER_ERROR,
          {
            code: "INVALID_ISSUE_ID_FORMAT",
            details: { issueId: params.id, expectedFormat: "PROJECT-123" },
            suggestions: [
              "Use the format PROJECT-123 (e.g., TH-456)",
              "Check the issue ID in YouTrack"
            ],
            toolName
          }
        );
      }
    }

    // Project key format validation
    if (params.projectKey && typeof params.projectKey === 'string') {
      if (!/^[A-Z][A-Z0-9]*$/.test(params.projectKey)) {
        throw new MCPError(
          `Invalid project key format: '${params.projectKey}'. Expected uppercase letters and numbers`,
          ErrorType.PARAMETER_ERROR,
          {
            code: "INVALID_PROJECT_KEY_FORMAT",
            details: { projectKey: params.projectKey, expectedFormat: "UPPERCASE_ALPHANUMERIC" },
            suggestions: [
              "Use uppercase letters and numbers only (e.g., TH, PROJ, DEV123)",
              "Check the project key in YouTrack"
            ],
            toolName
          }
        );
      }
    }

    // Date format validation
    if (params.date && typeof params.date === 'string') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
        throw new MCPError(
          `Invalid date format: '${params.date}'. Expected format: YYYY-MM-DD`,
          ErrorType.PARAMETER_ERROR,
          {
            code: "INVALID_DATE_FORMAT",
            details: { date: params.date, expectedFormat: "YYYY-MM-DD" },
            suggestions: [
              "Use ISO date format: YYYY-MM-DD (e.g., 2025-01-15)",
              "Ensure the date is valid"
            ],
            toolName
          }
        );
      }
    }
  }
}

// Output schema validation
export class OutputValidator {
  
  // Validate tool response against expected schema
  static validateOutput(data: any, toolName: string): void {
    const schema = OUTPUT_SCHEMAS[toolName as keyof typeof OUTPUT_SCHEMAS];
    if (!schema) return; // No schema defined, skip validation
    
    try {
      this.validateAgainstSchema(data, schema, toolName);
    } catch (error) {
      throw new MCPError(
        `Output validation failed for ${toolName}: ${error instanceof Error ? error.message : String(error)}`,
        ErrorType.SCHEMA_VALIDATION_ERROR,
        {
          code: "OUTPUT_SCHEMA_MISMATCH",
          details: { 
            toolName, 
            expectedSchema: schema,
            actualData: this.sanitizeForLogging(data)
          },
          suggestions: [
            "Check the tool implementation returns data in the expected format",
            "Verify the output schema definition is correct"
          ],
          toolName
        }
      );
    }
  }

  // Basic schema validation (simplified JSON Schema validation)
  private static validateAgainstSchema(data: any, schema: any, path: string = ""): void {
    if (schema.type === "object" && schema.properties) {
      if (typeof data !== "object" || data === null) {
        throw new Error(`Expected object at ${path}, got ${typeof data}`);
      }
      
      // Check required properties
      if (schema.required) {
        for (const required of schema.required) {
          if (!(required in data)) {
            throw new Error(`Missing required property '${required}' at ${path}`);
          }
        }
      }
      
      // Validate properties
      for (const [prop, propSchema] of Object.entries(schema.properties)) {
        if (prop in data) {
          this.validateAgainstSchema(data[prop], propSchema, `${path}.${prop}`);
        } else {
          // Check if missing property is required or allows null/undefined
          const propSchemaTyped = propSchema as any;
          const isRequired = schema.required && schema.required.includes(prop);
          const allowsNull = Array.isArray(propSchemaTyped.type) && propSchemaTyped.type.includes("null");
          
          if (isRequired && !allowsNull) {
            throw new Error(`Missing required property '${prop}' at ${path}`);
          }
          // If property is optional or allows null, it's OK to be missing
        }
      }
    } else if (schema.type === "array") {
      if (!Array.isArray(data)) {
        throw new Error(`Expected array at ${path}, got ${typeof data}`);
      }
      
      if (schema.items) {
        for (let i = 0; i < data.length; i++) {
          this.validateAgainstSchema(data[i], schema.items, `${path}[${i}]`);
        }
      }
    } else if (schema.oneOf) {
      // Handle oneOf schemas (used in manageWorkItems)
      const errors: string[] = [];
      let matched = false;
      
      for (const subSchema of schema.oneOf) {
        try {
          this.validateAgainstSchema(data, subSchema, path);
          matched = true;
          break;
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
      }
      
      if (!matched) {
        throw new Error(`Data at ${path} doesn't match any of the expected schemas: ${errors.join('; ')}`);
      }
    } else if (schema.type) {
      // Basic type validation
      const actualType = Array.isArray(data) ? "array" : typeof data;
      
      // Handle union types like ["string", "null"]
      if (Array.isArray(schema.type)) {
        const allowedTypes = schema.type;
        let isValid = false;
        
        for (const allowedType of allowedTypes) {
          if (allowedType === "null" && data === null) {
            isValid = true;
            break;
          } else if (allowedType === "integer" && typeof data === "number" && Number.isInteger(data)) {
            isValid = true;
            break;
          } else if (allowedType !== "integer" && actualType === allowedType) {
            isValid = true;
            break;
          }
        }
        
        if (!isValid) {
          throw new Error(`Expected ${allowedTypes.join(' or ')} at ${path}, got ${actualType}`);
        }
      } else {
        // Handle single type
        const expectedType = schema.type;
        
        if (expectedType === "integer" && (typeof data !== "number" || !Number.isInteger(data))) {
          throw new Error(`Expected integer at ${path}, got ${actualType}`);
        } else if (expectedType !== "integer" && actualType !== expectedType) {
          throw new Error(`Expected ${expectedType} at ${path}, got ${actualType}`);
        }
      }
    }
  }

  // Sanitize data for logging (remove sensitive information)
  private static sanitizeForLogging(data: any): any {
    if (typeof data !== "object" || data === null) return data;
    
    const sanitized = Array.isArray(data) ? [] : {};
    
    for (const [key, value] of Object.entries(data)) {
      // Skip sensitive fields
      if (key.toLowerCase().includes('token') || 
          key.toLowerCase().includes('password') || 
          key.toLowerCase().includes('secret')) {
        (sanitized as any)[key] = "[REDACTED]";
      } else if (typeof value === "object" && value !== null) {
        (sanitized as any)[key] = this.sanitizeForLogging(value);
      } else {
        (sanitized as any)[key] = value;
      }
    }
    
    return sanitized;
  }
}

// YouTrack API error handling
export class YouTrackErrorHandler {
  
  // Convert YouTrack API errors to structured MCP errors
  static handleYouTrackError(error: any, toolName: string): MCPError {
    if (error instanceof MCPError) {
      return error; // Already an MCP error
    }
    
    const message = error.message || String(error);
    
    // Parse YouTrack API error responses
    if (message.includes("YouTrack API Error")) {
      const statusMatch = message.match(/YouTrack API Error (\d+):/);
      const status = statusMatch ? parseInt(statusMatch[1]) : 0;
      
      return this.createYouTrackError(message, status, toolName, error);
    }
    
    // Handle network errors
    if (message.includes("ECONNREFUSED") || message.includes("ENOTFOUND")) {
      return new MCPError(
        "Cannot connect to YouTrack server",
        ErrorType.NETWORK_ERROR,
        {
          code: "CONNECTION_FAILED",
          details: { originalError: message },
          suggestions: [
            "Check if YouTrack server is running",
            "Verify the YT_BASE environment variable is correct",
            "Check network connectivity"
          ],
          toolName,
          cause: error
        }
      );
    }
    
    // Handle authentication errors
    if (message.includes(String(HTTP_STATUS.UNAUTHORIZED)) || message.includes("Unauthorized")) {
      return new MCPError(
        "Authentication failed with YouTrack",
        ErrorType.AUTHENTICATION_ERROR,
        {
          code: "AUTH_FAILED",
          details: { originalError: message },
          suggestions: [
            "Check if YT_TOKEN environment variable is set correctly",
            "Verify the token has not expired",
            "Ensure the token has sufficient permissions"
          ],
          toolName,
          cause: error
        }
      );
    }
    
    // Generic YouTrack API error
    return new MCPError(
      `YouTrack API error: ${message}`,
      ErrorType.YOUTRACK_API_ERROR,
      {
        code: "API_ERROR",
        details: { originalError: message },
        suggestions: [
          "Check the YouTrack server status",
          "Verify the request parameters are correct",
          "Check YouTrack server logs for more details"
        ],
        toolName,
        cause: error
      }
    );
  }
  
  private static createYouTrackError(message: string, status: number, toolName: string, originalError: any): MCPError {
    let errorType: ErrorType;
    let code: string;
    let suggestions: string[];
    
    switch (status) {
      case HTTP_STATUS.BAD_REQUEST:
        errorType = ErrorType.PARAMETER_ERROR;
        code = "BAD_REQUEST";
        suggestions = [
          "Check the request parameters are valid",
          "Verify the data format matches YouTrack expectations"
        ];
        break;
      case HTTP_STATUS.UNAUTHORIZED:
        errorType = ErrorType.AUTHENTICATION_ERROR;
        code = "UNAUTHORIZED";
        suggestions = [
          "Check if YT_TOKEN is set correctly",
          "Verify the token has not expired"
        ];
        break;
      case HTTP_STATUS.FORBIDDEN:
        errorType = ErrorType.PERMISSION_ERROR;
        code = "FORBIDDEN";
        suggestions = [
          "Check if the token has sufficient permissions",
          "Verify access to the requested resource"
        ];
        break;
      case HTTP_STATUS.NOT_FOUND:
        errorType = ErrorType.YOUTRACK_API_ERROR;
        code = "NOT_FOUND";
        suggestions = [
          "Check if the resource exists in YouTrack",
          "Verify the ID or key is correct"
        ];
        break;
      case HTTP_STATUS.UNPROCESSABLE_ENTITY:
        errorType = ErrorType.PARAMETER_ERROR;
        code = "UNPROCESSABLE_ENTITY";
        suggestions = [
          "Check the data validation requirements",
          "Verify all required fields are provided"
        ];
        break;
      case HTTP_STATUS.INTERNAL_SERVER_ERROR:
        errorType = ErrorType.YOUTRACK_API_ERROR;
        code = "INTERNAL_SERVER_ERROR";
        suggestions = [
          "Check YouTrack server status",
          "Try the request again later",
          "Contact YouTrack administrator if the issue persists"
        ];
        break;
      default:
        errorType = ErrorType.YOUTRACK_API_ERROR;
        code = `HTTP_${status}`;
        suggestions = [
          "Check YouTrack server status",
          "Verify the request is valid"
        ];
    }
    
    return new MCPError(
      message,
      errorType,
      {
        code,
        details: { httpStatus: status, originalError: message },
        suggestions,
        toolName,
        cause: originalError
      }
    );
  }
}

// JSON-RPC error response utilities
export class JSONRPCErrorHandler {
  
  // Create JSON-RPC 2.0 error response
  static createJSONRPCError(
    id: number | string | null,
    code: JSONRPCErrorCode,
    message: string,
    data?: any
  ): JSONRPCErrorResponse {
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
  
  // Handle tool not found errors
  static toolNotFound(id: number | string | null, toolName: string): JSONRPCErrorResponse {
    return this.createJSONRPCError(
      id,
      JSONRPC_ERRORS.METHOD_NOT_FOUND,
      `Tool not found: ${toolName}`,
      {
        toolName,
        availableTools: "Use tools/list to see available tools"
      }
    );
  }
  
  // Handle invalid parameters
  static invalidParams(id: number | string | null, details: any): JSONRPCErrorResponse {
    return this.createJSONRPCError(
      id,
      JSONRPC_ERRORS.INVALID_PARAMS,
      "Invalid parameters",
      details
    );
  }
  
  // Handle internal server errors
  static internalError(id: number | string | null, error: any): JSONRPCErrorResponse {
    return this.createJSONRPCError(
      id,
      JSONRPC_ERRORS.INTERNAL_ERROR,
      "Internal server error",
      {
        message: error instanceof Error ? error.message : String(error),
        timestamp: new Date().toISOString()
      }
    );
  }
}