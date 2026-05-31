// MCP Response Format Compliance
// Implements proper MCP response structure with ChatGPT optimizations

import { VALIDATION, TIME } from "./config/index.js";

// Valid MCP content types as per specification
export type MCPContentType = 
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "audio"; data: string; mimeType: string }
  | { type: "resource_link"; uri: string; name?: string; description?: string; mimeType?: string }
  | { type: "resource"; resource: { uri: string; mimeType?: string; text?: string } };

// MCP-compliant tool response format
export interface MCPToolResponse {
  // MCP content array - ONLY valid MCP types allowed
  content: MCPContentType[];
  // Structured data for model understanding (JSON allowed here)
  structuredContent?: any;
  // MCP error flag
  isError?: boolean;
  // ChatGPT component-only metadata (hidden from model)
  _meta?: {
    [key: string]: any;
  };
}

// OpenAI-specific metadata for tool descriptors
export interface OpenAIToolMetadata {
  "openai/toolInvocation/invoking"?: string;
  "openai/toolInvocation/invoked"?: string;
  "openai/outputTemplate"?: string;
  "openai/widgetAccessible"?: boolean;
  securitySchemes?: Array<{ type: string; [key: string]: any }>;
}

// Enhanced MCP tool descriptor with ChatGPT optimizations
export interface EnhancedMCPToolDescriptor {
  name: string;
  title?: string;
  description: string;
  inputSchema: any; // JSON Schema
  outputSchema?: any; // JSON Schema for validation
  annotations?: {
    readOnlyHint?: boolean;
  };
  _meta?: OpenAIToolMetadata;
}

// Type-safe parameter interfaces for consolidated tools
export interface SearchIssuesParams {
  query?: string;
  project?: string;
  assignee?: string;
  state?: string;
  recent?: number;
  unresolved?: boolean;
  overdue?: boolean;
  limit?: number;
}

export interface GetIssueParams {
  id: string;
}

export interface CreateIssueParams {
  projectKey: string;
  summary: string;
  description?: string;
}

export interface UpdateIssueParams {
  id: string;
  fields: Array<{
    name: string;
    value: string;
  }>;
}

export interface GetProjectParams {
  projectKey: string;
  includeStates?: boolean;
  includeMembers?: boolean;
  includeVersions?: boolean;
  includeStats?: boolean;
}

export interface ChangeIssueStateParams {
  id: string;
  state: string;
  assignee?: string;
  comment?: string;
}

export interface ManageWorkItemsParams {
  action: 'add' | 'get' | 'update' | 'delete' | 'total';
  issueId: string;
  workItemId?: string;
  minutes?: number;
  description?: string;
  date?: string;
  workType?: 'Development' | 'Testing' | 'Code Review';
  userLogin?: string;
}

export interface GetCommentsParams {
  id: string;
}

export interface AddCommentParams {
  id: string;
  text: string;
}

export interface GetAttachmentsParams {
  issueId: string;
  mimeType?: string;
  type?: 'images' | 'documents' | 'all';
}

// Union type for all consolidated tool parameters
export type ConsolidatedToolParams = 
  | SearchIssuesParams
  | GetIssueParams
  | CreateIssueParams
  | UpdateIssueParams
  | GetProjectParams
  | ChangeIssueStateParams
  | ManageWorkItemsParams
  | GetCommentsParams
  | AddCommentParams
  | GetAttachmentsParams
  | Record<string, never>; // For getCurrentUser and listProjects

// Response transformation utilities
export class MCPResponseTransformer {
  
  /**
   * Transform raw YouTrack data to MCP-compliant response format
   */
  static transformToMCPResponse(
    data: any, 
    summary: string, 
    options: {
      isError?: boolean;
      metadata?: Record<string, any>;
    } = {}
  ): MCPToolResponse {
    const content = [{
      type: "text" as const,
      text: summary
    }];
    
    // Validate content array
    if (!this.validateContentArray(content)) {
      throw new Error("Invalid content array: contains non-MCP compliant content types");
    }
    
    // STRICT TYPE ENFORCEMENT: Ensure structuredContent is never an array
    if (Array.isArray(data)) {
      // Wrap arrays in an object to ensure structuredContent is always an object
      data = {
        items: data,
        count: data.length,
        type: 'array'
      };
    }
    
    // Additional validation to ensure structuredContent is an object
    if (data !== null && data !== undefined && typeof data !== 'object') {
      data = { value: data, type: typeof data };
    }
    
    return {
      content,
      structuredContent: data,
      isError: options.isError || false,
      _meta: options.metadata
    };
  }

  /**
   * Transform raw data to ChatGPT-optimized response format
   */
  static transformToChatGPTResponse(
    data: any,
    summary: string,
    options: {
      isError?: boolean;
      metadata?: Record<string, any>;
      displayFormat?: 'table' | 'list' | 'card' | 'text';
      followUpSuggestions?: string[];
      context?: ChatGPTInvocationContext;
    } = {}
  ): ChatGPTToolResponse {
    const baseResponse = this.transformToMCPResponse(data, summary, {
      isError: options.isError,
      metadata: options.metadata
    });

    return {
      ...baseResponse,
      chatgpt: {
        displayFormat: options.displayFormat || this.inferDisplayFormat(data),
        followUpSuggestions: options.followUpSuggestions || this.generateFollowUpSuggestions(data, options.context),
        contextualHelp: this.generateContextualHelp(data, options.context)
      }
    };
  }

  /**
   * Infer optimal display format based on data structure
   */
  private static inferDisplayFormat(data: any): 'table' | 'list' | 'card' | 'text' {
    // Add null safety check
    if (!data) {
      return 'text';
    }
    
    if (Array.isArray(data)) {
      if (data.length > 5) return 'table';
      if (data.length > 1) return 'list';
      return 'card';
    }
    
    if (typeof data === 'object' && data !== null) {
      return 'card';
    }
    
    return 'text';
  }

  /**
   * Generate contextual follow-up suggestions
   */
  private static generateFollowUpSuggestions(data: any, _context?: ChatGPTInvocationContext): string[] {
    const suggestions: string[] = [];
    
    // Add null safety checks for array access
    if (!data) {
      return suggestions;
    }
    
    // Issue-related suggestions - validate array and first element
    if (Array.isArray(data) && data.length > 0) {
      const firstItem = data[0];
      if (firstItem && typeof firstItem === 'object' && firstItem.idReadable) {
        suggestions.push("Get details for a specific issue");
        suggestions.push("Filter by project or assignee");
        suggestions.push("Check recent activity");
      } else if (firstItem && typeof firstItem === 'object' && firstItem.shortName) {
        // Project-related suggestions for arrays
        suggestions.push("Get details for a specific project");
        suggestions.push("Search issues in a project");
      } else if (firstItem && typeof firstItem === 'object' && firstItem.idReadable && firstItem.hasContent !== undefined) {
        // Article-related suggestions for arrays
        suggestions.push("Get full content for a specific article");
        suggestions.push("Create a new article");
        suggestions.push("Update an existing article");
      }
    } else if (typeof data === 'object') {
      // Single issue suggestions
      if (data.idReadable) {
        suggestions.push("Add a comment to this issue");
        suggestions.push("Change issue state");
        suggestions.push("View work items");
      }
      // Single project suggestions
      else if (data.shortName) {
        suggestions.push("Search issues in this project");
        suggestions.push("View project members");
      }
      // Single article suggestions
      else if (data.idReadable && data.hasContent !== undefined) {
        if (data.hasContent) {
          suggestions.push("Update article content");
          suggestions.push("Append content to article");
          suggestions.push("Replace text in article");
        } else {
          suggestions.push("Add content to article");
        }
        suggestions.push("Delete this article");
      }
    }
    
    return suggestions.slice(0, 3); // Limit to 3 suggestions
  }

  /**
   * Generate contextual help based on data and context
   */
  private static generateContextualHelp(data: any, _context?: ChatGPTInvocationContext): string {
    // Add null safety check for data
    if (!data) {
      return "No data available. Please check your request parameters.";
    }
    
    if (Array.isArray(data) && data.length === 0) {
      return "No results found. Try adjusting your search criteria or check if the project/assignee exists.";
    }
    
    // Add null safety checks for nested properties
    if (_context?.userIntent && typeof _context.userIntent === 'string' && _context.userIntent.includes('search') && Array.isArray(data)) {
      return `Found ${data.length} result${data.length === 1 ? '' : 's'}. Use specific issue IDs to get more details.`;
    }
    
    return "Use the follow-up suggestions to explore related functionality.";
  }

  /**
   * Create error response in MCP format
   */
  static createErrorResponse(
    errorMessage: string,
    errorCode?: string,
    additionalData?: any
  ): MCPToolResponse {
    const content = [{
      type: "text" as const,
      text: `Error: ${errorMessage}`
    }];
    
    // Validate content array
    if (!this.validateContentArray(content)) {
      throw new Error("Invalid error content array: contains non-MCP compliant content types");
    }
    
    return {
      content,
      structuredContent: {
        error: errorCode || "UNKNOWN_ERROR",
        message: errorMessage,
        ...additionalData
      },
      isError: true,
      _meta: {
        errorCode,
        timestamp: new Date().toISOString()
      }
    };
  }

  /**
   * Generate human-readable summary for different data types
   */
  static generateSummary(data: any, operation: string): string {
    if (!data) return `${operation} completed with no data`;

    // Handle arrays (search results, lists)
    if (Array.isArray(data)) {
      if (data.length === 0) return `${operation} returned no results`;
      
      // Add null safety check before accessing data[0]
      const firstItem = data.length > 0 ? data[0] : null;
      if (!firstItem || typeof firstItem !== 'object') {
        return `${operation} returned ${data.length} item${data.length === 1 ? '' : 's'}`;
      }
      
      // Issues - validate array elements before mapping
      if (firstItem.idReadable) {
        const issueList = data
          .map(i => i?.idReadable)
          .filter(id => id !== null && id !== undefined)
          .join(', ');
        return `Found ${data.length} issue${data.length === 1 ? '' : 's'}: ${issueList}`;
      }
      
      // Projects - validate array elements before mapping
      if (firstItem.shortName) {
        const projectList = data
          .map(p => p?.shortName)
          .filter(name => name !== null && name !== undefined)
          .join(', ');
        return `Found ${data.length} project${data.length === 1 ? '' : 's'}: ${projectList}`;
      }
      
      // Work items — check duration BEFORE comments because work items also have text+author
      if (firstItem.duration) {
        const totalMinutes = data.reduce((sum, item) => {
          // Add null checks for nested properties
          const minutes = item?.duration?.minutes;
          return sum + (typeof minutes === 'number' ? minutes : 0);
        }, 0);
        const hours = Math.round(totalMinutes / TIME.MINUTES_PER_HOUR * TIME.HOUR_DECIMAL_PLACES) / TIME.HOUR_DECIMAL_PLACES;
        return `Found ${data.length} work item${data.length === 1 ? '' : 's'}, total: ${hours} hours`;
      }

      // Comments — text + author but no duration
      if (firstItem.text && firstItem.author) {
        return `Found ${data.length} comment${data.length === 1 ? '' : 's'}`;
      }

      // Attachments - validate nested properties
      if (firstItem.name && firstItem.mimeType) {
        return `Found ${data.length} attachment${data.length === 1 ? '' : 's'}`;
      }
      
      // Articles - validate nested properties
      if (firstItem.idReadable && firstItem.summary && firstItem.hasContent !== undefined) {
        const articleList = data
          .map(a => a?.idReadable)
          .filter(id => id !== null && id !== undefined)
          .slice(0, 5)
          .join(', ');
        const more = data.length > 5 ? ` and ${data.length - 5} more` : '';
        return `Found ${data.length} article${data.length === 1 ? '' : 's'}: ${articleList}${more}`;
      }
      
      // Tags - validate tag properties
      if (firstItem.id && firstItem.name && typeof firstItem.name === 'string') {
        if (data.length === 0) {
          return `No tags found`;
        }
        const tagList = data
          .map(t => t?.name)
          .filter(name => name !== null && name !== undefined)
          .join(', ');
        return `Found ${data.length} tag${data.length === 1 ? '' : 's'}: ${tagList}`;
      }
      
      return `${operation} returned ${data.length} item${data.length === 1 ? '' : 's'}`;
    }

    // Handle single objects
    if (typeof data === 'object') {
      // Issue - validate nested properties
      if (data.idReadable) {
        const summary = data.summary || 'No summary';
        const state = data.state || 'Unknown state';
        return `Issue ${data.idReadable}: ${summary} (${state})`;
      }
      
      // Project - validate required properties
      if (data.shortName && data.name) {
        return `Project ${data.shortName}: ${data.name}`;
      }
      
      // User - validate nested properties
      if (data.login) {
        const displayName = data.fullName || data.login;
        return `User: ${displayName}`;
      }
      
      // Comment - validate nested properties
      if (data.text && data.author) {
        const authorName = data.author?.fullName || data.author?.login || 'Unknown';
        const textLength = typeof data.text === 'string' ? data.text.length : 0;
        const previewLength = VALIDATION.PREVIEW_LENGTH * 2;
        const textPreview = typeof data.text === 'string' 
          ? data.text.substring(0, previewLength) 
          : '';
        return `Comment by ${authorName}: ${textPreview}${textLength > previewLength ? '...' : ''}`;
      }
      
      // Work item - validate nested properties
      if (data.duration) {
        const minutes = data.duration?.minutes || 0;
        const description = data.text ? ` - ${data.text}` : '';
        return `Work item: ${minutes} minutes${description}`;
      }
      
      // Wrapped article list response from manageArticles 'list' action
      if (Array.isArray(data.articles)) {
        const count = data.count ?? data.articles.length;
        const articleList = data.articles.slice(0, 5).map((a: any) => a?.idReadable).filter(Boolean).join(', ');
        const more = count > 5 ? ` and ${count - 5} more` : '';
        return `Found ${count} article${count === 1 ? '' : 's'}${articleList ? ': ' + articleList + more : ''}`;
      }

      // Article - validate nested properties
      if (data.idReadable && data.summary && data.hasContent !== undefined) {
        const contentInfo = data.hasContent 
          ? ` (${data.contentLength} characters)` 
          : ' (no content)';
        const recentTag = data.isRecent ? ' [Recently Updated]' : '';
        return `Article ${data.idReadable}: ${data.summary}${contentInfo}${recentTag}`;
      }
      
      // Success/status messages - validate nested properties
      if (data.success !== undefined) {
        const message = data.message || `${operation} ${data.success ? 'completed successfully' : 'failed'}`;
        return message;
      }
    }

    return `${operation} completed`;
  }

  /**
   * Validate content array contains only valid MCP types
   */
  static validateContentArray(content: any[]): boolean {
    const validTypes = ['text', 'image', 'audio', 'resource_link', 'resource'];
    
    return content.every(item => {
      if (!item || typeof item !== 'object' || !item.type) return false;
      
      if (!validTypes.includes(item.type)) return false;
      
      switch (item.type) {
        case 'text':
          return typeof item.text === 'string';
        case 'image':
        case 'audio':
          return typeof item.data === 'string' && typeof item.mimeType === 'string';
        case 'resource_link':
          return typeof item.uri === 'string';
        case 'resource':
          return item.resource && typeof item.resource.uri === 'string';
        default:
          return false;
      }
    });
  }

  /**
   * Validate complete MCP response structure with strict type enforcement
   */
  static validateMCPResponse(response: any): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    
    // Check required fields
    if (!response || typeof response !== 'object') {
      errors.push('Response must be an object');
      return { valid: false, errors };
    }
    
    // Validate content array
    if (!Array.isArray(response.content)) {
      errors.push('content must be an array');
    } else if (!this.validateContentArray(response.content)) {
      errors.push('content array contains invalid MCP content types');
    }
    
    // STRICT: Validate structuredContent is never an array
    if (response.structuredContent !== undefined) {
      if (Array.isArray(response.structuredContent)) {
        errors.push('structuredContent must be an object, not an array');
      } else if (response.structuredContent !== null && typeof response.structuredContent !== 'object') {
        errors.push('structuredContent must be an object or null');
      }
    }
    
    // Validate isError flag
    if (response.isError !== undefined && typeof response.isError !== 'boolean') {
      errors.push('isError must be a boolean');
    }
    
    // Validate _meta field
    if (response._meta !== undefined) {
      if (response._meta !== null && typeof response._meta !== 'object') {
        errors.push('_meta must be an object or null');
      } else if (Array.isArray(response._meta)) {
        errors.push('_meta must be an object, not an array');
      }
    }
    
    return { valid: errors.length === 0, errors };
  }
}

// ChatGPT-specific response format interfaces
export interface ChatGPTToolResponse {
  // Standard MCP response
  content: MCPContentType[];
  structuredContent?: any;
  isError?: boolean;
  _meta?: {
    [key: string]: any;
  };
  
  // ChatGPT-specific enhancements
  chatgpt?: {
    displayFormat?: 'table' | 'list' | 'card' | 'text';
    actionButtons?: Array<{
      label: string;
      action: string;
      parameters?: Record<string, any>;
    }>;
    followUpSuggestions?: string[];
    contextualHelp?: string;
  };
}

// ChatGPT tool invocation context
export interface ChatGPTInvocationContext {
  userId?: string;
  sessionId?: string;
  conversationId?: string;
  previousTools?: string[];
  userIntent?: string;
  preferences?: {
    verbosity?: 'minimal' | 'standard' | 'detailed';
    format?: 'structured' | 'narrative';
  };
}

// Enhanced tool descriptor specifically for ChatGPT integration
export interface ChatGPTToolDescriptor extends EnhancedMCPToolDescriptor {
  chatgptOptimizations?: {
    preferredDisplayFormat?: 'table' | 'list' | 'card' | 'text';
    suggestedFollowUps?: string[];
    contextualHints?: string[];
    parameterHints?: Record<string, string>;
  };
}

// Output schema definitions for consolidated tools
export const OUTPUT_SCHEMAS = {
  searchIssues: {
    type: "object",
    properties: {
      issues: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            idReadable: { type: "string" },
            summary: { type: "string" },
            state: { type: "string" },
            assignee: { type: ["string", "null"] },
            project: { 
              type: "object",
              properties: {
                shortName: { type: "string" },
                name: { type: "string" }
              }
            },
            updated: { type: "number" },
            isOverdue: { type: "boolean" }
          }
        }
      },
      totalCount: { type: "integer" }
    }
  },

  getIssue: {
    type: "object",
    properties: {
      id: { type: "string" },
      idReadable: { type: "string" },
      summary: { type: "string" },
      description: { type: ["string", "null"] },
      state: { type: "string" },
      assignee: { type: ["object", "null"] },
      project: { type: "object" },
      customFields: { type: "array" },
      updated: { type: "number" },
      created: { type: "number" }
    },
    required: ["id", "idReadable", "summary", "state", "project", "customFields", "updated", "created"]
  },

  createIssue: {
    type: "object",
    properties: {
      id: { type: "string" },
      idReadable: { type: "string" },
      summary: { type: "string" },
      project: { type: "object" }
    }
  },

  updateIssue: {
    type: "object",
    properties: {
      id: { type: "string" },
      idReadable: { type: "string" },
      summary: { type: "string" },
      updatedFields: { type: "array" }
    }
  },

  listProjects: {
    type: "object",
    properties: {
      projects: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            shortName: { type: "string" },
            name: { type: "string" },
            description: { type: ["string", "null"] }
          }
        }
      }
    }
  },

  getProject: {
    type: "object",
    properties: {
      id: { type: "string" },
      shortName: { type: "string" },
      name: { type: "string" },
      description: { type: ["string", "null"] },
      states: { type: "array" },
      members: { type: "array" },
      versions: { type: "array" },
      stats: { type: "object" }
    }
  },

  changeIssueState: {
    type: "object",
    properties: {
      id: { type: "string" },
      idReadable: { type: "string" },
      state: { type: "string" },
      assignee: { type: ["object", "null"] }
    }
  },

  manageWorkItems: {
    type: "object",
    oneOf: [
      {
        properties: {
          workItems: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                duration: { type: "object" },
                text: { type: ["string", "null"] },
                date: { type: "string" },
                author: { type: "object" },
                type: { type: "object" }
              }
            }
          }
        }
      },
      {
        properties: {
          id: { type: "string" },
          duration: { type: "object" },
          success: { type: "boolean" },
          totalMinutes: { type: "number" },
          totalHours: { type: "number" }
        }
      }
    ]
  },

  getComments: {
    type: "object",
    properties: {
      comments: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            text: { type: "string" },
            author: { type: "object" },
            created: { type: "number" },
            updated: { type: "number" }
          }
        }
      }
    }
  },

  addComment: {
    type: "object",
    properties: {
      id: { type: "string" },
      text: { type: "string" },
      author: { type: "object" },
      created: { type: "number" }
    }
  },

  getAttachments: {
    type: "object",
    properties: {
      attachments: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            size: { type: "number" },
            mimeType: { type: "string" },
            url: { type: "string" },
            author: { type: "object" },
            created: { type: "number" }
          }
        }
      }
    }
  },

  getCurrentUser: {
    type: "object",
    properties: {
      login: { type: "string" },
      fullName: { type: ["string", "null"] },
      email: { type: ["string", "null"] }
    }
  },

  listArticles: {
    type: "object",
    properties: {
      articles: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            idReadable: { type: "string" },
            summary: { type: "string" },
            project: {
              type: "object",
              properties: {
                id: { type: "string" },
                shortName: { type: "string" },
                name: { type: "string" }
              }
            },
            reporter: {
              type: ["object", "null"],
              properties: {
                login: { type: "string" },
                fullName: { type: "string" }
              }
            },
            created: { type: "number" },
            updated: { type: "number" },
            hasStar: { type: "boolean" },
            tags: {
              type: "array",
              items: { type: "string" }
            },
            hasContent: { type: "boolean" },
            contentLength: { type: "number" },
            isRecent: { type: "boolean" }
          },
          required: ["id", "idReadable", "summary", "project", "created", "updated", "hasStar", "tags", "hasContent", "contentLength", "isRecent"]
        }
      },
      totalCount: { type: "integer" }
    }
  },

  getArticle: {
    type: "object",
    properties: {
      id: { type: "string" },
      idReadable: { type: "string" },
      summary: { type: "string" },
      content: { type: ["string", "null"] },
      project: {
        type: "object",
        properties: {
          id: { type: "string" },
          shortName: { type: "string" },
          name: { type: "string" }
        }
      },
      reporter: {
        type: ["object", "null"],
        properties: {
          login: { type: "string" },
          fullName: { type: "string" }
        }
      },
      created: { type: "number" },
      updated: { type: "number" },
      updatedBy: {
        type: ["object", "null"],
        properties: {
          login: { type: "string" },
          fullName: { type: "string" }
        }
      },
      hasStar: { type: "boolean" },
      visibility: {
        type: ["object", "null"],
        properties: {
          permittedGroups: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" }
              }
            }
          },
          permittedUsers: {
            type: "array",
            items: {
              type: "object",
              properties: {
                login: { type: "string" }
              }
            }
          }
        }
      },
      tags: {
        type: "array",
        items: { type: "string" }
      },
      hasContent: { type: "boolean" },
      contentLength: { type: "number" },
      isRecent: { type: "boolean" },
      contentPagination: {
        type: ["object", "null"],
        properties: {
          totalLength: { type: "number" },
          start: { type: "number" },
          length: { type: "number" },
          hasMore: { type: "boolean" }
        }
      }
    },
    required: ["id", "idReadable", "summary", "project", "created", "updated", "hasStar", "tags", "hasContent", "contentLength", "isRecent"]
  },

  createArticle: {
    type: "object",
    properties: {
      id: { type: "string" },
      idReadable: { type: "string" },
      summary: { type: "string" },
      project: {
        type: "object",
        properties: {
          id: { type: "string" },
          shortName: { type: "string" },
          name: { type: "string" }
        }
      },
      reporter: {
        type: ["object", "null"],
        properties: {
          login: { type: "string" },
          fullName: { type: "string" }
        }
      },
      created: { type: "number" },
      updated: { type: "number" },
      hasStar: { type: "boolean" },
      tags: {
        type: "array",
        items: { type: "string" }
      },
      hasContent: { type: "boolean" },
      contentLength: { type: "number" }
    },
    required: ["id", "idReadable", "summary", "project", "created", "updated", "hasStar", "tags", "hasContent", "contentLength"]
  },

  updateArticle: {
    type: "object",
    properties: {
      id: { type: "string" },
      idReadable: { type: "string" },
      summary: { type: "string" },
      project: {
        type: "object",
        properties: {
          id: { type: "string" },
          shortName: { type: "string" },
          name: { type: "string" }
        }
      },
      updated: { type: "number" },
      updatedBy: {
        type: ["object", "null"],
        properties: {
          login: { type: "string" },
          fullName: { type: "string" }
        }
      },
      hasStar: { type: "boolean" },
      tags: {
        type: "array",
        items: { type: "string" }
      },
      hasContent: { type: "boolean" },
      contentLength: { type: "number" }
    },
    required: ["id", "idReadable", "summary", "project", "updated", "hasStar", "tags", "hasContent", "contentLength"]
  },

  deleteArticle: {
    type: "object",
    properties: {
      success: { type: "boolean" },
      message: { type: "string" },
      articleId: { type: "string" }
    },
    required: ["success", "message"]
  }
};