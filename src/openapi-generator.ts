// OpenAPI specification generator from MCP tools

import { getMcpSchemas } from "./tools/index.js";

// Convert MCP schema types to OpenAPI types
function convertMcpTypeToOpenApi(mcpProperty: any): any {
  const openApiProperty: any = {
    type: mcpProperty.type,
    description: mcpProperty.description
  };

  if (mcpProperty.minimum !== undefined) {
    openApiProperty.minimum = mcpProperty.minimum;
  }
  
  if (mcpProperty.maximum !== undefined) {
    openApiProperty.maximum = mcpProperty.maximum;
  }
  
  if (mcpProperty.default !== undefined) {
    openApiProperty.default = mcpProperty.default;
  }

  if (mcpProperty.format !== undefined) {
    openApiProperty.format = mcpProperty.format;
  }

  if (mcpProperty.items) {
    openApiProperty.items = convertMcpTypeToOpenApi(mcpProperty.items);
  }

  return openApiProperty;
}

// Convert MCP input schema to OpenAPI request body or parameters
function convertMcpSchemaToOpenApi(mcpSchema: any, toolName: string) {
  const { properties, required } = mcpSchema;
  
  // Convert properties recursively
  const openApiProperties: Record<string, any> = {};
  for (const [propName, propSchema] of Object.entries(properties || {})) {
    openApiProperties[propName] = convertMcpTypeToOpenApiRecursive(propSchema as any);
  }

  return {
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: openApiProperties,
            required: required || [],
            additionalProperties: false
          }
        }
      }
    },
    responses: {
      "200": {
        description: `Successful ${toolName} operation`,
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                success: { type: "boolean" },
                data: { type: "object" }
              }
            }
          }
        }
      },
      "400": {
        description: "Bad request",
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                success: { type: "boolean" },
                error: { type: "string" }
              }
            }
          }
        }
      }
    }
  };
}

// Recursive conversion for nested schemas
function convertMcpTypeToOpenApiRecursive(mcpProperty: any): any {
  const openApiProperty: any = {
    type: mcpProperty.type,
    description: mcpProperty.description
  };

  if (mcpProperty.minimum !== undefined) {
    openApiProperty.minimum = mcpProperty.minimum;
  }
  
  if (mcpProperty.maximum !== undefined) {
    openApiProperty.maximum = mcpProperty.maximum;
  }
  
  if (mcpProperty.default !== undefined) {
    openApiProperty.default = mcpProperty.default;
  }

  if (mcpProperty.format !== undefined) {
    openApiProperty.format = mcpProperty.format;
  }

  if (mcpProperty.items) {
    if (mcpProperty.items.type === 'object' && mcpProperty.items.properties) {
      // Handle nested object in array
      const itemProperties: Record<string, any> = {};
      for (const [propName, propSchema] of Object.entries(mcpProperty.items.properties)) {
        itemProperties[propName] = convertMcpTypeToOpenApiRecursive(propSchema as any);
      }
      
      openApiProperty.items = {
        type: 'object',
        properties: itemProperties,
        required: mcpProperty.items.required || [],
        additionalProperties: false
      };
    } else {
      openApiProperty.items = convertMcpTypeToOpenApiRecursive(mcpProperty.items);
    }
  }

  return openApiProperty;
}

// Generate complete OpenAPI specification
export function generateOpenApiSpec(): any {
  const mcpSchemas = getMcpSchemas();
  const paths: Record<string, any> = {};

  // Add existing manual endpoints
  paths["/api/projects"] = {
    get: {
      summary: "List all YouTrack projects",
      responses: {
        "200": {
          description: "List of projects",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean" },
                  data: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                        shortName: { type: "string" },
                        name: { type: "string" },
                        description: { type: "string" }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  };

  // Generate endpoints for all MCP tools
  for (const [toolName, toolSchema] of Object.entries(mcpSchemas)) {
    const tool = toolSchema as any;
    const pathName = `/api/tools/${toolName}`;
    
    const openApiSpec = convertMcpSchemaToOpenApi(tool.inputSchema, toolName);
    
    paths[pathName] = {
      post: {
        summary: tool.description,
        description: `Execute the ${toolName} tool. ${tool.description}`,
        tags: [getToolCategory(toolName)],
        ...openApiSpec
      }
    };
  }

  return {
    openapi: "3.0.0",
    info: {
      title: "YouTrack MCP API",
      version: "1.0.0",
      description: "Comprehensive YouTrack integration with 47+ tools for managing issues, projects, users, time tracking, and more."
    },
    servers: [
      {
        url: 'https://trackmcp.sheikh.cloud',
        description: "YouTrack MCP Server"
      }
    ],
    tags: [
      { name: "issues", description: "Issue management operations" },
      { name: "workflow", description: "Issue workflow and state management" },
      { name: "projects", description: "Project management operations" },
      { name: "comments", description: "Comment management operations" },
      { name: "users", description: "User management operations" },
      { name: "time-tracking", description: "Time tracking and work items" },
      { name: "attachments", description: "Attachment management operations" }
    ],
    paths
  };
}

// Helper function to determine tool category based on name
function getToolCategory(toolName: string): string {
  if (toolName.includes('Issue') || toolName.includes('search') || toolName.includes('Recent') || toolName.includes('My') || toolName.includes('Overdue') || toolName.includes('Unresolved')) {
    return 'issues';
  }
  if (toolName.includes('assign') || toolName.includes('Work') || toolName.includes('State') || toolName.includes('complete') || toolName.includes('reopen') || toolName.includes('block')) {
    return 'workflow';
  }
  if (toolName.includes('Project')) {
    return 'projects';
  }
  if (toolName.includes('Comment')) {
    return 'comments';
  }
  if (toolName.includes('User')) {
    return 'users';
  }
  if (toolName.includes('Work') || toolName.includes('Time') || toolName.includes('log')) {
    return 'time-tracking';
  }
  if (toolName.includes('Attachment')) {
    return 'attachments';
  }
  return 'general';
}