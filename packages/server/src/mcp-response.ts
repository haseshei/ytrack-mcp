// MCP Response Format Compliance


// Valid MCP content types as per specification
export type MCPContentType =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "audio"; data: string; mimeType: string }
  | { type: "resource_link"; uri: string; name?: string; description?: string; mimeType?: string }
  | { type: "resource"; resource: { uri: string; mimeType?: string; text?: string } };

// MCP-compliant tool response format
export interface MCPToolResponse {
  content: MCPContentType[];
  structuredContent?: any;
  isError?: boolean;
  _meta?: {
    [key: string]: any;
  };
}

// OpenAI-specific metadata included in tool descriptors
export interface OpenAIToolMetadata {
  "openai/toolInvocation/invoking"?: string;
  "openai/toolInvocation/invoked"?: string;
  "openai/outputTemplate"?: string;
  "openai/widgetAccessible"?: boolean;
  securitySchemes?: Array<{ type: string; [key: string]: any }>;
}

// Enhanced MCP tool descriptor
export interface EnhancedMCPToolDescriptor {
  name: string;
  title?: string | undefined;
  description: string;
  inputSchema: any;
  outputSchema?: any;
  annotations?: {
    readOnlyHint?: boolean | undefined;
  } | undefined;
  _meta?: OpenAIToolMetadata | undefined;
}

export class MCPResponseTransformer {

  static transformToMCPResponse(
    data: any,
    summary: string,
    options: {
      isError?: boolean;
      metadata?: Record<string, any>;
    } = {}
  ): MCPToolResponse {
    const content = [{ type: "text" as const, text: summary }];

    if (!this.validateContentArray(content)) {
      throw new Error("Invalid content array: contains non-MCP compliant content types");
    }

    // structuredContent must be an object, never a raw array
    if (Array.isArray(data)) {
      data = { items: data, count: data.length };
    } else if (data !== null && data !== undefined && typeof data !== 'object') {
      data = { value: data };
    }

    return {
      content,
      structuredContent: data,
      isError: options.isError || false,
      ...(options.metadata !== undefined ? { _meta: options.metadata } : {})
    };
  }

  /**
   * Generate a human-readable one-line summary for any tool result.
   *
   * The text content of every MCP response uses this. Keep it short and
   * unambiguous — detailed data lives in structuredContent.
   */
  static generateSummary(data: any, operation: string): string {
    if (data == null) return `${operation} completed`;

    // Explicit message from the action wins
    if (typeof data.message === 'string') return data.message;

    // Single-entity responses: identity fields take priority over any array properties
    if (typeof data === 'object' && !Array.isArray(data)) {
      if (data.idReadable) return `${data.idReadable}: ${data.summary ?? operation}`;
      if (data.login)      return `User: ${data.fullName ?? data.login}`;
      if (data.shortName)  return (`Project ${data.shortName}: ${data.name ?? ''}`).trimEnd();
      if (data.success != null) return `${operation} ${data.success ? 'succeeded' : 'failed'}`;
    }

    // Paginated envelope: { issues: [...], returned: 5, hasMore: true }
    const arrayKey = typeof data === 'object' && !Array.isArray(data)
      ? Object.keys(data).find(k => Array.isArray((data as any)[k]))
      : undefined;
    if (arrayKey) {
      const items = (data as any)[arrayKey] as unknown[];
      const count = (data as any).returned ?? (data as any).count ?? items.length;
      return `Found ${count} ${arrayKey}${(data as any).hasMore ? ' (more available)' : ''}`;
    }

    // Plain array
    if (Array.isArray(data)) {
      return `${data.length} result${data.length === 1 ? '' : 's'}`;
    }

    return `${operation} completed`;
  }

  static validateContentArray(content: any[]): boolean {
    const validTypes = ['text', 'image', 'audio', 'resource_link', 'resource'];

    return content.every(item => {
      if (!item || typeof item !== 'object' || !item.type) return false;
      if (!validTypes.includes(item.type)) return false;

      switch (item.type) {
        case 'text':          return typeof item.text === 'string';
        case 'image':
        case 'audio':         return typeof item.data === 'string' && typeof item.mimeType === 'string';
        case 'resource_link': return typeof item.uri === 'string';
        case 'resource':      return item.resource && typeof item.resource.uri === 'string';
        default:              return false;
      }
    });
  }

  static validateMCPResponse(response: any): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!response || typeof response !== 'object') {
      errors.push('Response must be an object');
      return { valid: false, errors };
    }

    if (!Array.isArray(response.content)) {
      errors.push('content must be an array');
    } else if (!this.validateContentArray(response.content)) {
      errors.push('content array contains invalid MCP content types');
    }

    if (response.structuredContent !== undefined) {
      if (Array.isArray(response.structuredContent)) {
        errors.push('structuredContent must be an object, not an array');
      } else if (response.structuredContent !== null && typeof response.structuredContent !== 'object') {
        errors.push('structuredContent must be an object or null');
      }
    }

    if (response.isError !== undefined && typeof response.isError !== 'boolean') {
      errors.push('isError must be a boolean');
    }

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
