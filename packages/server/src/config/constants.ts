/**
 * Configuration constants for the YouTrack MCP Server
 * 
 * This module centralizes all magic numbers and configuration values
 * used throughout the application for better maintainability.
 */

/**
 * Timeout constants (in milliseconds)
 */
export const TIMEOUTS = {
  /** Default timeout for general operations */
  DEFAULT_OPERATION: 30000,
  /** Timeout for graceful server shutdown */
  SHUTDOWN: 10000,
  /** Timeout for HTTP server startup */
  HTTP_SERVER_START: 10000,
  /** Timeout for stdout stream drain */
  STDOUT_DRAIN: 5000,
  /** Timeout for YouTrack API requests */
  YOUTRACK_API: 30000,
  /** Hard deadline for a single MCP message handler (backstop against stuck tools) */
  MESSAGE_HANDLER: 120_000,
} as const;

/**
 * Buffer size constants (in bytes)
 */
export const BUFFER_SIZES = {
  /** Default buffer size for stdio transport (1MB) */
  STDIO_DEFAULT: 1024 * 1024,
  /** Maximum buffer size for stdio transport (10MB) */
  STDIO_MAX: 10 * 1024 * 1024,
  /** Maximum HTTP request body size (2MB) */
  HTTP_BODY: 2 * 1024 * 1024,
} as const;

/**
 * Pagination and limit constants
 */
export const LIMITS = {
  /** Default number of issues to return in search results */
  DEFAULT_ISSUE_LIMIT: 50,
  /** Maximum number of issues allowed in a single request */
  MAX_ISSUE_LIMIT: 200,
  /** Minimum number of issues that can be requested */
  MIN_ISSUE_LIMIT: 1,
  /** Default number of days for recent issue queries */
  DEFAULT_RECENT_DAYS: 7,
  /** Maximum number of days for recent issue queries */
  MAX_RECENT_DAYS: 365,
  /** Number of tools to return per page in tools/list */
  TOOLS_LIST_PAGE_SIZE: 100,
  /** Default number of articles to return in list results */
  DEFAULT_ARTICLE_LIMIT: 42,
  /** Maximum number of articles allowed in a single request */
  MAX_ARTICLE_LIMIT: 100,
} as const;

/**
 * Network configuration constants
 */
export const NETWORK = {
  /** Default HTTP server port */
  DEFAULT_HTTP_PORT: 3000,
  /** Default HTTP server host */
  DEFAULT_HTTP_HOST: '0.0.0.0',
  /** Maximum number of concurrent HTTP connections */
  MAX_HTTP_CONNECTIONS: 100,
  /** Maximum concurrent in-flight YouTrack API requests */
  MAX_CONCURRENT_API_REQUESTS: 10,
  /** Interval for heartbeat/keepalive messages (in milliseconds) */
  HEARTBEAT_INTERVAL: 30000,
  /** Interval for status reporting in debug mode (in milliseconds) */
  STATUS_REPORT_INTERVAL: 60000,
} as const;

/**
 * Retry configuration for network operations
 */
export const RETRY = {
  /** Maximum number of retry attempts for failed operations */
  MAX_ATTEMPTS: 3,
  /** Initial delay before first retry (in milliseconds) */
  INITIAL_DELAY: 1000,
  /** Maximum delay between retries (in milliseconds) */
  MAX_DELAY: 10000,
  /** Multiplier for exponential backoff */
  BACKOFF_MULTIPLIER: 2,
  /** Jitter factor to randomize retry delays (0.0 to 1.0) */
  JITTER_FACTOR: 0.1,
} as const;

/**
 * JSON-RPC 2.0 error codes
 * @see https://www.jsonrpc.org/specification#error_object
 */
export const JSONRPC_ERRORS = {
  /** Invalid JSON was received by the server */
  PARSE_ERROR: -32700,
  /** The JSON sent is not a valid Request object */
  INVALID_REQUEST: -32600,
  /** The method does not exist / is not available */
  METHOD_NOT_FOUND: -32601,
  /** Invalid method parameter(s) */
  INVALID_PARAMS: -32602,
  /** Internal JSON-RPC error */
  INTERNAL_ERROR: -32603,
  /** Server error (implementation-defined) */
  SERVER_ERROR: -32000,
} as const;

/**
 * HTTP status codes
 */
export const HTTP_STATUS = {
  /** Success status code */
  OK: 200,
  /** No content status code */
  NO_CONTENT: 204,
  /** Bad request status code */
  BAD_REQUEST: 400,
  /** Unauthorized status code */
  UNAUTHORIZED: 401,
  /** Forbidden status code */
  FORBIDDEN: 403,
  /** Not found status code */
  NOT_FOUND: 404,
  /** Unprocessable entity status code */
  UNPROCESSABLE_ENTITY: 422,
  /** Too many requests status code */
  TOO_MANY_REQUESTS: 429,
  /** Internal server error status code */
  INTERNAL_SERVER_ERROR: 500,
  /** Bad gateway status code */
  BAD_GATEWAY: 502,
  /** Service unavailable status code */
  SERVICE_UNAVAILABLE: 503,
  /** Gateway timeout status code */
  GATEWAY_TIMEOUT: 504,
  /** Minimum success status code */
  MIN_SUCCESS: 200,
  /** Maximum success status code (exclusive) */
  MAX_SUCCESS: 300,
} as const;

/**
 * Rate limiting constants
 */
export const RATE_LIMIT = {
  /** Rate limit window in milliseconds (1 minute) */
  WINDOW_MS: 60000,
  /** Maximum requests per window */
  MAX_REQUESTS: 100,
} as const;

/**
 * Validation constants
 */
export const VALIDATION = {
  /** Minimum buffer size for stdio transport (1KB) */
  MIN_BUFFER_SIZE: 1024,
  /** Maximum project name length */
  MAX_PROJECT_NAME_LENGTH: 100,
  /** Maximum project description length */
  MAX_PROJECT_DESCRIPTION_LENGTH: 1000,
  /** Minimum issue summary length */
  MIN_SUMMARY_LENGTH: 3,
  /** Maximum issue summary length */
  MAX_SUMMARY_LENGTH: 255,
  /** Maximum issue description length (32KB) */
  MAX_DESCRIPTION_LENGTH: 32768,
  /** Maximum tag length */
  MAX_TAG_LENGTH: 50,
  /** Maximum comment length */
  MAX_COMMENT_LENGTH: 5000,
  /** Preview text length for error messages */
  PREVIEW_LENGTH: 50,
  /** Maximum HTTP connections */
  MAX_HTTP_CONNECTIONS: 200,
  /** Minimum timeout value in milliseconds */
  MIN_TIMEOUT_MS: 1000,
  /** Minimum port number */
  MIN_PORT: 1,
  /** Maximum port number */
  MAX_PORT: 65535,
  /** Template application delay in milliseconds */
  TEMPLATE_APPLICATION_DELAY: 1000,
  /** Maximum article summary/title length */
  MAX_ARTICLE_SUMMARY_LENGTH: 255,
  /** Maximum article content length (32KB) */
  MAX_ARTICLE_CONTENT_LENGTH: 32768,
} as const;

/**
 * Time conversion constants
 */
export const TIME = {
  /** Milliseconds per second */
  MS_PER_SECOND: 1000,
  /** Minutes per hour */
  MINUTES_PER_HOUR: 60,
  /** Decimal places for hour calculations */
  HOUR_DECIMAL_PLACES: 100,
} as const;
