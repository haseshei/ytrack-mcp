// Tool registration and schema generation system

import { z } from "zod";
import { ToolDefinition, ToolParam, ToolCategory } from "../youtrack/types.js";
import { 
  MCPToolResponse, 
  EnhancedMCPToolDescriptor, 
  OpenAIToolMetadata,
  MCPResponseTransformer,
  OUTPUT_SCHEMAS
} from "../mcp-response.js";
import { 
  MCPError, 
  ErrorType, 
  ParameterValidator, 
  OutputValidator,
  YouTrackErrorHandler
} from "../error-handling.js";

// Schema generation from TypeScript interfaces
export function generateZodSchema(params: Record<string, ToolParam>): z.ZodSchema {
  const shape: Record<string, z.ZodTypeAny> = {};
  
  for (const [name, param] of Object.entries(params)) {
    let schema: z.ZodTypeAny;
    
    switch (param.type) {
      case 'string':
        schema = z.string();
        break;
      case 'number':
      case 'integer':
        schema = z.number();
        if (param.type === 'integer') {
          schema = (schema as z.ZodNumber).int();
        }
        if (param.minimum !== undefined) schema = (schema as z.ZodNumber).min(param.minimum);
        if (param.maximum !== undefined) schema = (schema as z.ZodNumber).max(param.maximum);
        break;
      case 'boolean':
        schema = z.boolean();
        break;
      case 'array':
        let itemSchema: z.ZodTypeAny;
        if (param.items?.type === 'string') {
          itemSchema = z.string();
        } else if (param.items?.type === 'object') {
          // Handle object items for arrays
          const itemShape: Record<string, z.ZodTypeAny> = {};
          if (param.items.properties) {
            for (const [propName, propDef] of Object.entries(param.items.properties)) {
              const propParam = propDef as ToolParam;
              let propSchema = propParam.type === 'string' ? z.string() : z.any();
              if (param.items.required?.includes(propName)) {
                itemShape[propName] = propSchema;
              } else {
                itemShape[propName] = propSchema.optional();
              }
            }
          }
          itemSchema = z.object(itemShape);
        } else {
          itemSchema = z.any();
        }
        schema = z.array(itemSchema);
        break;
      default:
        schema = z.any();
    }
    
    if (param.default !== undefined) {
      schema = schema.default(param.default);
    }
    
    if (!param.required) {
      schema = schema.optional();
    }
    
    shape[name] = schema;
  }
  
  return z.object(shape);
}

// Generate MCP input schema from tool parameters
export function generateMcpSchema(params: Record<string, ToolParam>): any {
  const properties: Record<string, any> = {};
  const required: string[] = [];
  
  for (const [name, param] of Object.entries(params)) {
    const property: any = {
      type: param.type === 'array' ? 'array' : param.type,
      description: param.description
    };
    
    if (param.type === 'array' && param.items) {
      if (param.items.type === 'object' && param.items.properties) {
        // Handle object items in arrays
        const itemProperties: Record<string, any> = {};
        const itemRequired: string[] = [];
        
        for (const [propName, propDef] of Object.entries(param.items.properties)) {
          const propParam = propDef as ToolParam;
          itemProperties[propName] = {
            type: propParam.type,
            description: propParam.description
          };
          if (param.items.required?.includes(propName)) {
            itemRequired.push(propName);
          }
        }
        
        property.items = {
          type: 'object',
          properties: itemProperties,
          required: itemRequired.length > 0 ? itemRequired : undefined,
          additionalProperties: false
        };
      } else {
        property.items = { type: param.items.type };
      }
    }
    
    if (param.default !== undefined) {
      property.default = param.default;
    }
    
    if (param.minimum !== undefined) {
      property.minimum = param.minimum;
    }
    
    if (param.maximum !== undefined) {
      property.maximum = param.maximum;
    }
    
    if (param.format !== undefined) {
      property.format = param.format;
    }
    
    if (param.minLength !== undefined) {
      property.minLength = param.minLength;
    }
    
    if (param.maxLength !== undefined) {
      property.maxLength = param.maxLength;
    }
    
    if (param.pattern !== undefined) {
      property.pattern = param.pattern;
    }
    
    if (param.enum !== undefined) {
      property.enum = param.enum;
    }
    
    properties[name] = property;
    
    if (param.required !== false) {
      required.push(name);
    }
  }
  
  return {
    type: "object",
    properties,
    required: required.length > 0 ? required : undefined,
    additionalProperties: false
  };
}

// Enhanced tool definition with MCP compliance
export interface EnhancedToolDefinition extends ToolDefinition {
  mcpMetadata?: {
    title?: string;
    outputSchema?: any;
    annotations?: {
      readOnlyHint?: boolean;
    };
    openaiMetadata?: OpenAIToolMetadata;
  };
}

// Tool registration system
export class ToolRegistry {
  private categories: Map<string, ToolCategory> = new Map();
  private tools: Map<string, EnhancedToolDefinition> = new Map();
  
  registerCategory(name: string, description: string): void {
    this.categories.set(name, { name, description, tools: [] });
  }
  
  registerTool(tool: EnhancedToolDefinition): void {
    this.tools.set(tool.name, tool);
    
    // Add to category
    const category = this.categories.get(tool.category);
    if (category) {
      category.tools.push(tool);
    }
  }
  
  getTool(name: string): EnhancedToolDefinition | undefined {
    return this.tools.get(name);
  }
  
  getAllTools(): EnhancedToolDefinition[] {
    return Array.from(this.tools.values());
  }
  
  getToolsByCategory(categoryName: string): EnhancedToolDefinition[] {
    const category = this.categories.get(categoryName);
    return category ? category.tools : [];
  }
  
  getCategories(): ToolCategory[] {
    return Array.from(this.categories.values());
  }
  
  // Generate tools object for MCP server with response transformation
  generateToolsObject(): Record<string, any> {
    const result: Record<string, any> = {};
    
    for (const tool of this.getAllTools()) {
      result[tool.name] = {
        input: generateZodSchema(tool.params),
        handler: this.wrapHandlerWithMCPResponse(tool)
      };
    }
    
    return result;
  }
  
  // Generate enhanced MCP tool schemas with ChatGPT optimizations
  generateMcpSchemas(): Record<string, EnhancedMCPToolDescriptor> {
    const result: Record<string, EnhancedMCPToolDescriptor> = {};
    
    for (const tool of this.getAllTools()) {
      const outputSchema = tool.mcpMetadata?.outputSchema || OUTPUT_SCHEMAS[tool.name as keyof typeof OUTPUT_SCHEMAS];
      
      result[tool.name] = {
        name: tool.name,
        title: tool.mcpMetadata?.title,
        description: tool.description,
        inputSchema: generateMcpSchema(tool.params),
        outputSchema,
        annotations: tool.mcpMetadata?.annotations || {
          readOnlyHint: this.isReadOnlyTool(tool.name)
        },
        _meta: {
          ...this.generateOpenAIMetadata(tool),
          ...tool.mcpMetadata?.openaiMetadata,
          // MCP back-compatibility
          securitySchemes: [{ type: "noauth" }]
        }
      };
    }
    
    return result;
  }

  // Wrap tool handler to return MCP-compliant responses with enhanced validation
  private wrapHandlerWithMCPResponse(tool: EnhancedToolDefinition) {
    return async (args: any): Promise<MCPToolResponse> => {
      try {
        // Step 1: Parameter validation
        this.validateToolParameters(args, tool);
        
        // Step 2: Execute tool handler
        const result = await tool.handler(args);
        
        // Step 3: Output validation
        OutputValidator.validateOutput(result, tool.name);
        
        // Step 4: Transform to MCP response
        const summary = MCPResponseTransformer.generateSummary(result, tool.name);
        
        const mcpResponse = MCPResponseTransformer.transformToMCPResponse(result, summary, {
          metadata: {
            toolName: tool.name,
            category: tool.category,
            timestamp: new Date().toISOString(),
            validated: true
          }
        });
        
        // Step 5: Strict MCP response validation
        const validation = MCPResponseTransformer.validateMCPResponse(mcpResponse);
        if (!validation.valid) {
          throw new MCPError(
            `MCP response validation failed for ${tool.name}: ${validation.errors.join(', ')}`,
            ErrorType.SCHEMA_VALIDATION_ERROR,
            {
              code: "MCP_RESPONSE_INVALID",
              details: { 
                toolName: tool.name,
                validationErrors: validation.errors,
                response: mcpResponse
              },
              suggestions: [
                "Check tool implementation returns data in correct format",
                "Ensure structuredContent is an object, not an array",
                "Verify content array contains only valid MCP types"
              ],
              toolName: tool.name
            }
          );
        }
        
        return mcpResponse;
      } catch (error) {
        // Handle MCP errors (already structured)
        if (error instanceof MCPError) {
          return error.toMCPResponse();
        }
        
        // Handle YouTrack API errors
        const mcpError = YouTrackErrorHandler.handleYouTrackError(error, tool.name);
        return mcpError.toMCPResponse();
      }
    };
  }

  // Enhanced parameter validation for tools
  private validateToolParameters(args: any, tool: EnhancedToolDefinition): void {
    // Validate required parameters
    const requiredFields = Object.entries(tool.params)
      .filter(([_, param]) => param.required !== false)
      .map(([name, _]) => name);
    
    ParameterValidator.validateRequired(args, requiredFields, tool.name);
    
    // Validate parameter constraints
    const constraints: Record<string, any> = {};
    for (const [name, param] of Object.entries(tool.params)) {
      constraints[name] = {
        type: param.type === 'integer' ? 'number' : param.type,
        minimum: param.minimum,
        maximum: param.maximum,
        minLength: param.minLength,
        maxLength: param.maxLength,
        pattern: param.pattern,
        enum: param.enum
      };
    }
    
    ParameterValidator.validateParameterConstraints(args, constraints, tool.name);
    
    // YouTrack-specific validation
    ParameterValidator.validateYouTrackParams(args, tool.name);
  }

  // Generate OpenAI-specific metadata for tools
  private generateOpenAIMetadata(tool: EnhancedToolDefinition): OpenAIToolMetadata {
    const metadata: OpenAIToolMetadata = {
      "openai/toolInvocation/invoking": this.getInvokingMessage(tool.name),
      "openai/toolInvocation/invoked": this.getInvokedMessage(tool.name),
      "openai/widgetAccessible": false
    };

    // Add output template for specific tools
    if (tool.name === 'searchIssues' || tool.name === 'getIssue') {
      metadata["openai/outputTemplate"] = "ui://widget/issue-list.html";
    } else if (tool.name === 'listProjects' || tool.name === 'getProject') {
      metadata["openai/outputTemplate"] = "ui://widget/project-info.html";
    }

    return metadata;
  }

  // Generate invoking messages for different tool types
  private getInvokingMessage(toolName: string): string {
    const messages: Record<string, string> = {
      searchIssues: "Searching issues...",
      getIssue: "Fetching issue details...",
      createIssue: "Creating issue...",
      updateIssue: "Updating issue...",
      listProjects: "Loading projects...",
      getProject: "Fetching project details...",
      changeIssueState: "Changing issue state...",
      manageWorkItems: "Managing work items...",
      getComments: "Loading comments...",
      addComment: "Adding comment...",
      getAttachments: "Loading attachments...",
      getCurrentUser: "Fetching user info..."
    };
    return messages[toolName] || `Executing ${toolName}...`;
  }

  // Generate invoked messages for different tool types
  private getInvokedMessage(toolName: string): string {
    const messages: Record<string, string> = {
      searchIssues: "Found issues",
      getIssue: "Issue loaded",
      createIssue: "Issue created",
      updateIssue: "Issue updated",
      listProjects: "Projects loaded",
      getProject: "Project loaded",
      changeIssueState: "State changed",
      manageWorkItems: "Work items managed",
      getComments: "Comments loaded",
      addComment: "Comment added",
      getAttachments: "Attachments loaded",
      getCurrentUser: "User info loaded"
    };
    return messages[toolName] || `${toolName} completed`;
  }

  // Determine if a tool is read-only
  private isReadOnlyTool(toolName: string): boolean {
    const readOnlyTools = [
      'searchIssues', 'getIssue', 'listProjects', 'getProject', 
      'getComments', 'getAttachments', 'getCurrentUser'
    ];
    return readOnlyTools.includes(toolName);
  }
}

// Singleton registry
export const toolRegistry = new ToolRegistry();

// Helper function to register a tool with less boilerplate and MCP metadata
export function registerTool(
  name: string,
  description: string,
  category: string,
  params: Record<string, ToolParam>,
  handler: (...args: any[]) => Promise<any>,
  options: { 
    dangerous?: boolean;
    title?: string;
    outputSchema?: any;
    annotations?: { readOnlyHint?: boolean };
    openaiMetadata?: OpenAIToolMetadata;
  } = {}
): void {
  toolRegistry.registerTool({
    name,
    description,
    category,
    params,
    handler,
    dangerous: options.dangerous,
    mcpMetadata: {
      title: options.title,
      outputSchema: options.outputSchema,
      annotations: options.annotations,
      openaiMetadata: options.openaiMetadata
    }
  });
}