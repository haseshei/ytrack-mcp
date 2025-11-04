// Core YouTrack API client with consistent patterns

import { request } from "undici";
import { YouTrackConfig, ApiResponse, YouTrackIssue, CustomField } from "./types.js";
import { MCPError, ErrorType } from "../error-handling.js";

export class YouTrackClient {
  private config: YouTrackConfig;

  constructor(baseUrl: string, token: string) {
    this.config = { baseUrl, token };
  }

  // Core HTTP client with enhanced error handling
  async request<T = any>(path: string, options: any = {}): Promise<T> {
    const url = `${this.config.baseUrl}${path}`;
    const headers = {
      "Authorization": `Bearer ${this.config.token}`,
      "Accept": "application/json",
      "Content-Type": "application/json",
      ...(options.headers || {})
    };
    
    const body = options.body && typeof options.body !== "string" 
      ? JSON.stringify(options.body) 
      : options.body;

    try {
      const res = await request(url, { ...options, headers, body });
      const text = await res.body.text();
      
      if (res.statusCode < 200 || res.statusCode >= 300) {
        // Create structured error with status code and response body
        const errorMessage = this.parseErrorMessage(text, res.statusCode);
        throw new MCPError(
          errorMessage,
          this.getErrorTypeFromStatus(res.statusCode),
          {
            code: `HTTP_${res.statusCode}`,
            details: {
              url: path,
              method: options.method || 'GET',
              statusCode: res.statusCode,
              responseBody: text,
              requestBody: body
            },
            suggestions: this.getErrorSuggestions(res.statusCode)
          }
        );
      }
      
      return text ? JSON.parse(text) : ({} as T);
    } catch (error) {
      // Re-throw MCP errors as-is
      if (error instanceof MCPError) {
        throw error;
      }
      
      // Handle network and other errors
      console.error(`YouTrack API request failed: ${path}`, error);
      
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      // Network connection errors
      if (errorMessage.includes('ECONNREFUSED') || errorMessage.includes('ENOTFOUND')) {
        throw new MCPError(
          `Cannot connect to YouTrack server at ${this.config.baseUrl}`,
          ErrorType.NETWORK_ERROR,
          {
            code: "CONNECTION_FAILED",
            details: {
              baseUrl: this.config.baseUrl,
              path,
              originalError: errorMessage
            },
            suggestions: [
              "Check if YouTrack server is running",
              "Verify the YT_BASE environment variable is correct",
              "Check network connectivity",
              "Ensure the server URL is accessible"
            ]
          }
        );
      }
      
      // JSON parsing errors
      if (errorMessage.includes('JSON')) {
        throw new MCPError(
          "Invalid JSON response from YouTrack server",
          ErrorType.YOUTRACK_API_ERROR,
          {
            code: "INVALID_JSON_RESPONSE",
            details: {
              path,
              originalError: errorMessage
            },
            suggestions: [
              "Check if the YouTrack server is responding correctly",
              "Verify the API endpoint is valid"
            ]
          }
        );
      }
      
      // Generic error
      throw new MCPError(
        `YouTrack API request failed: ${errorMessage}`,
        ErrorType.YOUTRACK_API_ERROR,
        {
          code: "REQUEST_FAILED",
          details: {
            path,
            originalError: errorMessage
          },
          suggestions: [
            "Check the request parameters",
            "Verify YouTrack server status",
            "Check server logs for more details"
          ]
        }
      );
    }
  }

  // Parse error message from YouTrack response
  private parseErrorMessage(responseBody: string, statusCode: number): string {
    try {
      const parsed = JSON.parse(responseBody);
      
      // YouTrack error format
      if (parsed.error_description) {
        return parsed.error_description;
      }
      
      if (parsed.error) {
        return typeof parsed.error === 'string' ? parsed.error : JSON.stringify(parsed.error);
      }
      
      if (parsed.message) {
        return parsed.message;
      }
      
      // Field validation errors
      if (parsed.errors && Array.isArray(parsed.errors)) {
        return parsed.errors.map((e: any) => e.message || e.error || String(e)).join('; ');
      }
      
    } catch {
      // Not JSON, return as-is
    }
    
    return responseBody || `HTTP ${statusCode} error`;
  }

  // Map HTTP status codes to error types
  private getErrorTypeFromStatus(statusCode: number): ErrorType {
    switch (statusCode) {
      case 400:
        return ErrorType.PARAMETER_ERROR;
      case 401:
        return ErrorType.AUTHENTICATION_ERROR;
      case 403:
        return ErrorType.PERMISSION_ERROR;
      case 404:
        return ErrorType.YOUTRACK_API_ERROR; // Resource not found
      case 422:
        return ErrorType.VALIDATION_ERROR;
      case 429:
        return ErrorType.YOUTRACK_API_ERROR; // Rate limiting
      case 500:
      case 502:
      case 503:
      case 504:
        return ErrorType.YOUTRACK_API_ERROR; // Server errors
      default:
        return ErrorType.YOUTRACK_API_ERROR;
    }
  }

  // Get suggestions based on HTTP status code
  private getErrorSuggestions(statusCode: number): string[] {
    switch (statusCode) {
      case 400:
        return [
          "Check the request parameters are valid",
          "Verify the data format matches YouTrack expectations",
          "Review the API documentation for correct parameter format"
        ];
      case 401:
        return [
          "Check if YT_TOKEN environment variable is set correctly",
          "Verify the token has not expired",
          "Ensure the token is valid and active"
        ];
      case 403:
        return [
          "Check if the token has sufficient permissions",
          "Verify access to the requested resource",
          "Contact YouTrack administrator for permission issues"
        ];
      case 404:
        return [
          "Check if the resource exists in YouTrack",
          "Verify the ID or key is correct",
          "Ensure the project/issue/resource is accessible"
        ];
      case 422:
        return [
          "Check the data validation requirements",
          "Verify all required fields are provided",
          "Review field constraints and formats"
        ];
      case 429:
        return [
          "Reduce the request rate",
          "Wait before retrying the request",
          "Check YouTrack rate limiting policies"
        ];
      case 500:
      case 502:
      case 503:
      case 504:
        return [
          "Check YouTrack server status",
          "Try the request again later",
          "Contact YouTrack administrator if the issue persists"
        ];
      default:
        return [
          "Check YouTrack server status",
          "Verify the request is valid",
          "Review YouTrack server logs"
        ];
    }
  }

  // Standardized field selection for different entity types
  getStandardFields(entityType: 'issue' | 'project' | 'user' | 'comment' | 'workItem' | 'attachment'): string {
    const fieldMaps = {
      issue: 'id,idReadable,summary,description,updated,created,project(shortName,name),customFields(name,value(name,login,fullName,text)),links(direction,linkType(name),issues(id,idReadable,summary))',
      project: 'id,shortName,name,description',
      user: 'login,fullName,email',
      comment: 'id,text,author(login,fullName),created,updated',
      workItem: 'id,duration(minutes),text,date,author(login,fullName),type(name)',
      attachment: 'id,name,size,mimeType,url,author(login,fullName),created'
    };
    return fieldMaps[entityType];
  }

  // Transform custom fields to YouTrack format
  transformCustomFields(fields: Record<string, any>): CustomField[] {
    return Object.entries(fields).map(([name, value]) => {
      if (typeof value === "string") {
        return { 
          name, 
          value: { text: value },
          $type: "SimpleIssueCustomField"
        };
      }
      if (value && value.name) {
        // Use the provided $type or determine based on field name
        const valueType = value.$type || this.getFieldValueType(name);
        const fieldType = this.getFieldType(name, valueType);
        
        return { 
          name, 
          value: { name: value.name, $type: valueType },
          $type: fieldType
        };
      }
      if (value && value.login) {
        return { 
          name, 
          value: { login: value.login, $type: "User" },
          $type: "SingleUserIssueCustomField"
        };
      }
      return { name, value, $type: "SimpleIssueCustomField" };
    });
  }

  // Determine the correct value type for a field
  private getFieldValueType(fieldName: string): string {
    // Common field mappings
    const fieldTypeMap: Record<string, string> = {
      'Type': 'EnumBundleElement',
      'Priority': 'EnumBundleElement', 
      'State': 'StateBundleElement',
      'Assignee': 'User',
      'Estimation': 'PeriodValue'
    };
    
    return fieldTypeMap[fieldName] || 'EnumBundleElement';
  }

  // Determine the correct field type based on value type
  private getFieldType(fieldName: string, valueType: string): string {
    if (valueType === 'User') {
      return 'SingleUserIssueCustomField';
    }
    if (valueType === 'StateBundleElement') {
      return 'StateIssueCustomField';
    }
    if (valueType === 'EnumBundleElement') {
      return 'SingleEnumIssueCustomField';
    }
    return 'SimpleIssueCustomField';
  }

  // Transform response data with computed fields
  transformIssue(issue: any): YouTrackIssue {
    const transformed: YouTrackIssue = {
      ...issue,
      isOverdue: this.checkIfOverdue(issue),
      timeSpent: this.calculateTimeSpent(issue),
      state: this.extractState(issue),
      assignee: this.extractAssignee(issue)
    };
    return transformed;
  }

  private checkIfOverdue(issue: any): boolean {
    const dueDate = issue.customFields?.find((f: any) => f.name === 'Due Date')?.value;
    if (!dueDate) return false;
    return new Date(dueDate) < new Date();
  }

  private calculateTimeSpent(issue: any): number {
    // This would need to be calculated from work items in a real implementation
    return 0;
  }

  private extractState(issue: any): string | undefined {
    return issue.customFields?.find((f: any) => f.name === 'State')?.value?.name;
  }

  private extractAssignee(issue: any): any {
    return issue.customFields?.find((f: any) => f.name === 'Assignee')?.value || null;
  }
}

// Singleton instance
let clientInstance: YouTrackClient | null = null;

export function getYouTrackClient(): YouTrackClient {
  if (!clientInstance) {
    const baseUrl = process.env.YT_BASE;
    const token = process.env.YT_TOKEN;
    
    if (!baseUrl || !token) {
      throw new MCPError(
        "YouTrack configuration missing: YT_BASE and YT_TOKEN environment variables are required",
        ErrorType.AUTHENTICATION_ERROR,
        {
          code: "MISSING_CONFIGURATION",
          details: {
            hasBaseUrl: !!baseUrl,
            hasToken: !!token,
            requiredVars: ["YT_BASE", "YT_TOKEN"]
          },
          suggestions: [
            "Set YT_BASE environment variable to your YouTrack server URL",
            "Set YT_TOKEN environment variable to your YouTrack API token",
            "Check the environment configuration in your deployment"
          ]
        }
      );
    }
    
    clientInstance = new YouTrackClient(baseUrl, token);
  }
  return clientInstance;
}