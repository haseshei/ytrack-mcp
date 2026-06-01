/**
 * Logging module providing structured, level-aware logging across all components.
 * 
 * This module implements a structured logger that outputs JSON-formatted log entries
 * to stderr to avoid interfering with stdio transport. It supports log level filtering
 * and context-aware logging for better observability.
 */

/**
 * Log levels in order of severity (ERROR > WARN > INFO > DEBUG)
 */
export enum LogLevel {
  ERROR = 'ERROR',
  WARN = 'WARN',
  INFO = 'INFO',
  DEBUG = 'DEBUG'
}

/**
 * Context information that can be attached to log entries.
 * Provides structured metadata for better log analysis and debugging.
 */
export interface LogContext {
  /** Component or module name generating the log */
  component?: string;
  /** Transport type (stdio, http) if applicable */
  transport?: string;
  /** Connection or session identifier */
  connectionId?: string;
  /** Tool name if the log is related to a specific tool */
  toolName?: string;
  /** Additional context fields */
  [key: string]: any;
}

/**
 * Logger interface defining the contract for all logger implementations.
 * Provides methods for each log level with optional context.
 */
export interface Logger {
  /**
   * Log an error message. Use for errors that require immediate attention.
   * @param message - The error message to log
   * @param context - Optional context information
   */
  error(message: string, context?: LogContext): void;

  /**
   * Log a warning message. Use for potentially problematic situations.
   * @param message - The warning message to log
   * @param context - Optional context information
   */
  warn(message: string, context?: LogContext): void;

  /**
   * Log an informational message. Use for general operational messages.
   * @param message - The info message to log
   * @param context - Optional context information
   */
  info(message: string, context?: LogContext): void;

  /**
   * Log a debug message. Use for detailed diagnostic information.
   * @param message - The debug message to log
   * @param context - Optional context information
   */
  debug(message: string, context?: LogContext): void;
}

/**
 * Structured logger implementation that outputs JSON-formatted log entries.
 * 
 * Features:
 * - Log level filtering
 * - Structured JSON output
 * - Context merging (default + per-log context)
 * - Always logs to stderr to avoid stdio transport interference
 * 
 * @example
 * ```typescript
 * const logger = new StructuredLogger(LogLevel.INFO, { component: 'MyComponent' });
 * logger.info('Operation started', { operation: 'processData' });
 * logger.error('Operation failed', { operation: 'processData', error: 'Connection timeout' });
 * ```
 */
export class StructuredLogger implements Logger {
  /**
   * Creates a new structured logger instance.
   * 
   * @param level - Minimum log level to output (logs below this level are filtered)
   * @param defaultContext - Default context to include in all log entries
   */
  constructor(
    private level: LogLevel,
    private defaultContext?: LogContext
  ) {}

  /**
   * Log an error message.
   * @param message - The error message
   * @param context - Optional additional context
   */
  error(message: string, context?: LogContext): void {
    this.log(LogLevel.ERROR, message, context);
  }

  /**
   * Log a warning message.
   * @param message - The warning message
   * @param context - Optional additional context
   */
  warn(message: string, context?: LogContext): void {
    this.log(LogLevel.WARN, message, context);
  }

  /**
   * Log an informational message.
   * @param message - The info message
   * @param context - Optional additional context
   */
  info(message: string, context?: LogContext): void {
    this.log(LogLevel.INFO, message, context);
  }

  /**
   * Log a debug message.
   * @param message - The debug message
   * @param context - Optional additional context
   */
  debug(message: string, context?: LogContext): void {
    this.log(LogLevel.DEBUG, message, context);
  }

  /**
   * Internal logging method that handles level filtering and output formatting.
   * 
   * @param level - The log level for this entry
   * @param message - The log message
   * @param context - Optional context to merge with default context
   */
  private log(level: LogLevel, message: string, context?: LogContext): void {
    // Filter out logs below the configured level
    if (!this.shouldLog(level)) return;

    // Build structured log entry
    const logEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...this.defaultContext,
      ...context,
    };

    // Always use stderr to avoid interfering with stdio transport
    console.error(JSON.stringify(logEntry));
  }

  /**
   * Determines if a log at the given level should be output.
   * 
   * @param level - The log level to check
   * @returns true if the log should be output, false otherwise
   */
  private shouldLog(level: LogLevel): boolean {
    const levels = [LogLevel.ERROR, LogLevel.WARN, LogLevel.INFO, LogLevel.DEBUG];
    return levels.indexOf(level) <= levels.indexOf(this.level);
  }
}

/**
 * Factory function for creating loggers with component-specific context.
 * 
 * This is the recommended way to create loggers throughout the application.
 * It ensures consistent logger configuration and automatically adds component context.
 * 
 * @param component - The component name to include in all log entries
 * @param level - The minimum log level (defaults to INFO)
 * @returns A configured Logger instance
 * 
 * @example
 * ```typescript
 * const logger = createLogger('TransportManager', LogLevel.DEBUG);
 * logger.info('Transport initialized');
 * // Output: {"timestamp":"2024-01-01T00:00:00.000Z","level":"INFO","message":"Transport initialized","component":"TransportManager"}
 * ```
 */
export function createLogger(component: string, level: LogLevel = LogLevel.INFO): Logger {
  return new StructuredLogger(level, { component });
}
