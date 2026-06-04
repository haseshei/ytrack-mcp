// Core YouTrack API client with consistent patterns

import { request } from "undici";
import { YouTrackConfig, YouTrackIssue, YouTrackArticle, CustomField, IssueFieldsInput, PeriodFieldInput } from "./types.js";
import { MCPError, ErrorType } from "../error-handling.js";
import { HTTP_STATUS, TIMEOUTS, NETWORK, RETRY } from "../config/index.js";
import { Logger, createLogger, LogLevel } from "../logging/logger.js";
import { withRetry } from "./retry.js";
import { IConnectionPool, PooledConnection } from "./connection-pool.js";
import { Semaphore } from "./semaphore.js";
import { CircuitBreaker } from "./circuit-breaker.js";

export class YouTrackClient {
  private config: YouTrackConfig;
  private logger: Logger;
  private connectionPool?: IConnectionPool | undefined;
  private readonly semaphore: Semaphore;
  private readonly circuit: CircuitBreaker;

  constructor(baseUrl: string, token: string, logger?: Logger, connectionPool?: IConnectionPool) {
    this.config = { baseUrl, token };
    this.logger = logger || createLogger('YouTrackClient', LogLevel.INFO);
    this.connectionPool = connectionPool;
    this.semaphore = new Semaphore(NETWORK.MAX_CONCURRENT_API_REQUESTS);
    this.circuit = new CircuitBreaker();

    if (this.connectionPool) {
      this.logger.info('Connection pool enabled for YouTrack client');
    }
  }

  getBaseUrl(): string {
    return this.config.baseUrl;
  }

  // Core HTTP client with retry logic for idempotent operations only.
  // Mutations (POST, PUT, DELETE, PATCH) are never retried to prevent duplicates.
  async request<T = any>(path: string, options: any = {}): Promise<T> {
    const method = (options.method || 'GET').toUpperCase();
    const isIdempotent = ['GET', 'HEAD', 'OPTIONS'].includes(method);

    if (isIdempotent) {
      return withRetry(
        () => this.makeRequest<T>(path, options),
        {},
        this.logger
      );
    }
    return this.makeRequest<T>(path, options);
  }

  // Internal method that performs the actual HTTP request
  private async makeRequest<T = any>(path: string, options: any = {}): Promise<T> {
    if (this.circuit.isOpen()) {
      throw new MCPError(
        "YouTrack API is temporarily unavailable (circuit open after repeated failures). Retry in a few seconds.",
        ErrorType.NETWORK_ERROR,
        {
          code: "CIRCUIT_OPEN",
          suggestions: ["Wait a moment and retry", "Check YouTrack server status"],
        }
      );
    }

    // 429-specific retry: up to 3 attempts regardless of HTTP method.
    // A rate-limit response is not a server fault, so we do NOT record circuit-breaker
    // failures and we do NOT use the generic withRetry path (which skips mutations).
    const MAX_429_RETRIES = 3;
    let attempt429 = 0;

    while (true) {
      await this.semaphore.acquire();
      try {
        const result = await this.makeRequestInner<T>(path, options);
        this.circuit.recordSuccess();
        return result;
      } catch (error) {
        const is429 =
          error instanceof MCPError &&
          (error.details as any)?.statusCode === HTTP_STATUS.TOO_MANY_REQUESTS;

        if (is429 && attempt429 < MAX_429_RETRIES) {
          // Do NOT record a circuit-breaker failure — rate limiting is not a server fault.
          attempt429++;

          // Honour Retry-After if the server provided one; otherwise use exponential
          // backoff with jitter (matching the pattern in retry.ts).
          const retryAfterSeconds: number | undefined = (error as MCPError).details
            ? ((error as MCPError).details as any)?.retryAfter
            : undefined;

          let delayMs: number;
          if (retryAfterSeconds !== undefined && retryAfterSeconds > 0) {
            delayMs = retryAfterSeconds * 1000;
          } else {
            // Exponential backoff: 1 s, 2 s, 4 s … capped at RETRY.MAX_DELAY
            const base = Math.min(
              RETRY.INITIAL_DELAY * Math.pow(RETRY.BACKOFF_MULTIPLIER, attempt429 - 1),
              RETRY.MAX_DELAY
            );
            // ±JITTER_FACTOR jitter
            const jitter = base * RETRY.JITTER_FACTOR * (Math.random() * 2 - 1);
            delayMs = Math.max(0, base + jitter);
          }

          this.logger.warn(
            `YouTrack rate-limited (429), retrying (attempt ${attempt429}/${MAX_429_RETRIES})`,
            { path, method: options.method || 'GET', delayMs }
          );

          await new Promise(resolve => setTimeout(resolve, delayMs));
          // Continue the while loop — semaphore will be re-acquired at top
          continue;
        }

        // For all other errors: only count server / network faults against the circuit,
        // not client errors (4xx other than 429).
        if (!is429) {
          if (error instanceof MCPError && error.type !== ErrorType.NETWORK_ERROR && error.type !== ErrorType.YOUTRACK_API_ERROR) {
            throw error;
          }
          this.circuit.recordFailure();
        }
        throw error;
      } finally {
        this.semaphore.release();
      }
    }
  }

  private async makeRequestInner<T = any>(path: string, options: any = {}): Promise<T> {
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

    // Use connection pool if available
    let connection: PooledConnection | undefined;
    if (this.connectionPool) {
      connection = await this.connectionPool.acquire();
    }

    try {
      // Add timeout to the request using TIMEOUTS.YOUTRACK_API constant
      const requestOptions = { 
        ...options, 
        headers, 
        body,
        headersTimeout: TIMEOUTS.YOUTRACK_API,
        bodyTimeout: TIMEOUTS.YOUTRACK_API,
        // Use pooled connection's agent if available
        ...(connection ? { dispatcher: connection.agent } : {})
      };
      
      const res = await request(url, requestOptions);
      const text = await res.body.text();
      
      if (res.statusCode < HTTP_STATUS.MIN_SUCCESS || res.statusCode >= HTTP_STATUS.MAX_SUCCESS) {
        // Release connection back to pool on HTTP error (connection is still valid)
        if (connection && this.connectionPool) {
          this.connectionPool.release(connection);
          connection = undefined; // Prevent double release in catch block
        }
        
        // Create structured error with status code and response body
        const errorMessage = this.parseErrorMessage(text, res.statusCode);

        // Extract Retry-After header for 429 responses so callers can honour it
        const retryAfterRaw = res.statusCode === HTTP_STATUS.TOO_MANY_REQUESTS
          ? (res.headers['retry-after'] as string | undefined)
          : undefined;
        const retryAfterSeconds = retryAfterRaw ? parseFloat(retryAfterRaw) : undefined;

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
              ...(retryAfterSeconds !== undefined && !Number.isNaN(retryAfterSeconds)
                ? { retryAfter: retryAfterSeconds }
                : {})
            },
            suggestions: this.getErrorSuggestions(res.statusCode)
          }
        );
      }
      
      // Release connection back to pool on success
      if (connection && this.connectionPool) {
        this.connectionPool.release(connection);
        connection = undefined; // Prevent double release in catch block
      }
      
      return text ? JSON.parse(text) : ({} as T);
    } catch (error) {
      // Only handle connection if it hasn't been released yet
      if (connection && this.connectionPool) {
        // Check if this is a connection-level error
        const errorMessage = error instanceof Error ? error.message : String(error);
        const isConnectionError = errorMessage.includes('ECONNREFUSED') || 
                                  errorMessage.includes('ENOTFOUND') ||
                                  errorMessage.includes('ETIMEDOUT') ||
                                  errorMessage.includes('socket');
        
        if (isConnectionError) {
          this.logger.warn('Connection failure detected, destroying pooled connection', {
            connectionId: connection.id,
            error: errorMessage
          });
          this.connectionPool.destroy(connection);
        } else {
          // For non-connection errors, release the connection back to pool
          this.connectionPool.release(connection);
        }
      }
      
      // Re-throw MCP errors as-is
      if (error instanceof MCPError) {
        throw error;
      }
      
      // Handle network and other errors
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      this.logger.error('YouTrack API request failed', {
        path,
        method: options.method || 'GET',
        error: errorMessage
      });
      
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
      case HTTP_STATUS.BAD_REQUEST:
        return ErrorType.PARAMETER_ERROR;
      case HTTP_STATUS.UNAUTHORIZED:
        return ErrorType.AUTHENTICATION_ERROR;
      case HTTP_STATUS.FORBIDDEN:
        return ErrorType.PERMISSION_ERROR;
      case HTTP_STATUS.NOT_FOUND:
        return ErrorType.YOUTRACK_API_ERROR; // Resource not found
      case HTTP_STATUS.UNPROCESSABLE_ENTITY:
        return ErrorType.VALIDATION_ERROR;
      case HTTP_STATUS.TOO_MANY_REQUESTS:
        return ErrorType.YOUTRACK_API_ERROR; // Rate limiting
      case HTTP_STATUS.INTERNAL_SERVER_ERROR:
      case HTTP_STATUS.BAD_GATEWAY:
      case HTTP_STATUS.SERVICE_UNAVAILABLE:
      case HTTP_STATUS.GATEWAY_TIMEOUT:
        return ErrorType.YOUTRACK_API_ERROR; // Server errors
      default:
        return ErrorType.YOUTRACK_API_ERROR;
    }
  }

  // Get suggestions based on HTTP status code
  private getErrorSuggestions(statusCode: number): string[] {
    switch (statusCode) {
      case HTTP_STATUS.BAD_REQUEST:
        return [
          "Check the request parameters are valid",
          "Verify the data format matches YouTrack expectations",
          "Review the API documentation for correct parameter format"
        ];
      case HTTP_STATUS.UNAUTHORIZED:
        return [
          "Check if YT_TOKEN environment variable is set correctly",
          "Verify the token has not expired",
          "Ensure the token is valid and active"
        ];
      case HTTP_STATUS.FORBIDDEN:
        return [
          "Check if the token has sufficient permissions",
          "Verify access to the requested resource",
          "Contact YouTrack administrator for permission issues"
        ];
      case HTTP_STATUS.NOT_FOUND:
        return [
          "Check if the resource exists in YouTrack",
          "Verify the ID or key is correct",
          "Ensure the project/issue/resource is accessible"
        ];
      case HTTP_STATUS.UNPROCESSABLE_ENTITY:
        return [
          "Check the data validation requirements",
          "Verify all required fields are provided",
          "Review field constraints and formats"
        ];
      case HTTP_STATUS.TOO_MANY_REQUESTS:
        return [
          "Reduce the request rate",
          "Wait before retrying the request",
          "Check YouTrack rate limiting policies"
        ];
      case HTTP_STATUS.INTERNAL_SERVER_ERROR:
      case HTTP_STATUS.BAD_GATEWAY:
      case HTTP_STATUS.SERVICE_UNAVAILABLE:
      case HTTP_STATUS.GATEWAY_TIMEOUT:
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
  getStandardFields(entityType: 'issue' | 'project' | 'user' | 'comment' | 'workItem' | 'attachment' | 'article', includeDescription: boolean = false): string {
    const fieldMaps = {
      // For search: exclude description to improve performance (descriptions can be very long)
      // For getIssue: include description when explicitly requested
      issue: includeDescription 
        ? 'id,idReadable,summary,description,updated,created,project(shortName,name),customFields(name,value(name,login,fullName,text)),links(direction,linkType(name),issues(id,idReadable,summary))'
        : 'id,idReadable,summary,updated,created,project(shortName,name),customFields(name,value(name,login,fullName,text)),links(direction,linkType(name),issues(id,idReadable,summary))',
      project: 'id,shortName,name,description',
      user: 'login,fullName,email',
      comment: 'id,text,author(login,fullName),created,updated',
      workItem: 'id,duration(minutes),text,date,author(login,fullName),type(name)',
      attachment: 'id,name,size,mimeType,url,author(login,fullName),created',
      // For list: exclude content to improve performance (content can be very long)
      // For getArticle: include content when explicitly requested
      article: includeDescription
        ? 'id,idReadable,summary,content,project(id,shortName,name),reporter(login,fullName),created,updated,updatedBy(login,fullName),hasStar,visibility(permittedGroups(name),permittedUsers(login)),tags(name),parentArticle(id,idReadable,summary),childArticles(id,idReadable,summary,hasChildren),hasChildren,ordinal'
        : 'id,idReadable,summary,project(id,shortName,name),reporter(login,fullName),created,updated,hasStar,tags(name),parentArticle(id,idReadable,summary),hasChildren,ordinal'
    };
    return fieldMaps[entityType];
  }

  // Transform custom fields to YouTrack format
  transformCustomFields(fields: IssueFieldsInput): CustomField[] {
    return Object.entries(fields).map(([name, value]) => {
      if (typeof value === "string") {
        // Determine the correct types for this field name
        const valueType = this.getFieldValueType(name);
        const fieldType = this.getFieldType(name, valueType);

        if (fieldType === 'SingleUserIssueCustomField') {
          // User fields need login
          return { name, value: { login: value, $type: 'User' }, $type: fieldType };
        }
        if (fieldType !== 'SimpleIssueCustomField') {
          // Enum / State fields — YouTrack needs {name: "..."} not {text: "..."}
          return { name, value: { name: value, $type: valueType }, $type: fieldType };
        }
        // Plain text / integer fields
        return {
          name,
          value: { text: value },
          $type: "SimpleIssueCustomField"
        };
      }
      if (Array.isArray(value)) {
        // Multi-valued field (e.g. Tags) — pass array through
        return { name, value, $type: "MultiEnumIssueCustomField" };
      }
      if ('login' in value) {
        // UserFieldInput
        return {
          name,
          value: { login: value.login, $type: "User" },
          $type: "SingleUserIssueCustomField"
        };
      }
      if ('minutes' in value) {
        // PeriodFieldInput (estimation)
        const periodValue = value as PeriodFieldInput;
        return {
          name,
          value: { minutes: periodValue.minutes, $type: "PeriodValue" },
          $type: "PeriodIssueCustomField"
        };
      }
      // NamedFieldInput: { name: string, $type?: string }
      const valueType = value.$type ?? this.getFieldValueType(name);
      const fieldType = this.getFieldType(name, valueType);
      return {
        name,
        value: { name: value.name, $type: valueType },
        $type: fieldType
      };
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
  private getFieldType(_fieldName: string, valueType: string): string {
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

  private extractState(issue: any): string | undefined {
    return issue.customFields?.find((f: any) => f.name === 'State')?.value?.name;
  }

  private extractAssignee(issue: any): any {
    return issue.customFields?.find((f: any) => f.name === 'Assignee')?.value || null;
  }

  /**
   * Transform article response data with computed fields
   * @param article - Raw article data from YouTrack API
   * @returns Transformed article with computed fields
   */
  transformArticle(article: any): YouTrackArticle {
    return {
      id: article.id,
      idReadable: article.idReadable,
      summary: article.summary,
      content: article.content,
      project: article.project,
      reporter: article.reporter,
      created: article.created,
      updated: article.updated,
      updatedBy: article.updatedBy,
      hasStar: article.hasStar,
      visibility: article.visibility,
      tags: article.tags?.map((t: any) => t.name) || [],
      // Hierarchy fields
      parentArticle: article.parentArticle || null,
      childArticles: article.childArticles || undefined,
      hasChildren: article.hasChildren || false,
      ordinal: article.ordinal,
      // Computed fields
      hasContent: !!article.content,
      contentLength: article.content?.length || 0,
      isRecent: this.isRecentlyUpdated(article.updated)
    };
  }

  /**
   * Check if article was updated recently (within 7 days)
   * @param timestamp - Update timestamp in milliseconds
   * @returns True if updated within last 7 days
   */
  private isRecentlyUpdated(timestamp: number): boolean {
    const sevenDaysAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
    return timestamp > sevenDaysAgo;
  }
}

// Singleton instance
let clientInstance: YouTrackClient | null = null;

export function getYouTrackClient(logger?: Logger, connectionPool?: IConnectionPool): YouTrackClient {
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
    
    clientInstance = new YouTrackClient(baseUrl, token, logger, connectionPool);
  }
  return clientInstance;
}

/**
 * Reset the singleton instance (useful for testing)
 */
export function resetYouTrackClient(): void {
  clientInstance = null;
}