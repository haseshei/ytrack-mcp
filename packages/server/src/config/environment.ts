/**
 * Environment configuration loading and validation
 * 
 * This module handles loading configuration from environment variables
 * and provides validation to ensure all required values are present.
 */

import { TIMEOUTS, BUFFER_SIZES, NETWORK } from './constants.js';
import { LogLevel } from '../logging/logger.js';
export { LogLevel };

/**
 * Transport-specific configuration
 */
export interface TransportConfig {
  stdio: {
    enabled: boolean;
    timeout: number;
    bufferSize: number;
  };
  http: {
    enabled: boolean;
    port: number;
    host: string;
    corsOrigin?: string | undefined;
  };
}

/**
 * Complete server configuration
 */
export interface ServerConfig {
  youtrack: {
    baseUrl: string;
    token: string;
  };
  transports: TransportConfig;
  logging: {
    level: LogLevel;
  };
  resources: {
    repoRoot: string;
    docsRoot: string;
  };
}

/**
 * Configuration validation error
 */
export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}

/**
 * Load configuration from environment variables
 * 
 * @returns Complete server configuration with defaults applied
 * @throws {ConfigurationError} If required configuration is missing or invalid
 */
export function loadConfig(): ServerConfig {
  // Required YouTrack configuration
  const baseUrl = process.env.YT_BASE || process.env.YOUTRACK_BASE_URL;
  const token = process.env.YT_TOKEN || process.env.YOUTRACK_TOKEN;

  if (!baseUrl) {
    throw new ConfigurationError(
      'YouTrack base URL is required. Set YT_BASE or YOUTRACK_BASE_URL environment variable.'
    );
  }

  if (!token) {
    throw new ConfigurationError(
      'YouTrack token is required. Set YT_TOKEN or YOUTRACK_TOKEN environment variable.'
    );
  }

  // Transport configuration
  const mcpMode = process.env.MCP_MODE?.toLowerCase();
  const httpPort = parseInt(process.env.HTTP_PORT || String(NETWORK.DEFAULT_HTTP_PORT), 10);
  const httpHost = process.env.HTTP_HOST || NETWORK.DEFAULT_HTTP_HOST;

  // Determine which transports are enabled
  const stdioEnabled = !mcpMode || mcpMode === 'stdio' || mcpMode === 'both';
  const httpEnabled = mcpMode === 'http' || mcpMode === 'both';

  // Logging configuration
  const logLevelStr = (process.env.LOG_LEVEL || 'INFO').toUpperCase();
  const logLevel = Object.values(LogLevel).includes(logLevelStr as LogLevel)
    ? (logLevelStr as LogLevel)
    : LogLevel.INFO;

  // Resource paths
  const repoRoot = process.env.REPO_ROOT || process.cwd();
  const docsRoot = process.env.DOCS_ROOT || `${repoRoot}/docs`;

  const config: ServerConfig = {
    youtrack: {
      baseUrl: baseUrl.replace(/\/$/, ''), // Remove trailing slash
      token,
    },
    transports: {
      stdio: {
        enabled: stdioEnabled,
        timeout: TIMEOUTS.DEFAULT_OPERATION,
        bufferSize: BUFFER_SIZES.STDIO_DEFAULT,
      },
      http: {
        enabled: httpEnabled,
        port: httpPort,
        host: httpHost,
        corsOrigin: process.env.CORS_ORIGIN,
      },
    },
    logging: {
      level: logLevel,
    },
    resources: {
      repoRoot,
      docsRoot,
    },
  };

  // Validate the configuration
  validateConfig(config);

  return config;
}

/**
 * Validate server configuration
 * 
 * @param config - Configuration to validate
 * @throws {ConfigurationError} If configuration is invalid
 */
export function validateConfig(config: ServerConfig): void {
  // Validate YouTrack URL format
  try {
    new URL(config.youtrack.baseUrl);
  } catch (error) {
    throw new ConfigurationError(
      `Invalid YouTrack base URL: ${config.youtrack.baseUrl}. Must be a valid URL.`
    );
  }

  // Validate YouTrack token is not empty
  if (!config.youtrack.token.trim()) {
    throw new ConfigurationError('YouTrack token cannot be empty.');
  }

  // Validate at least one transport is enabled
  if (!config.transports.stdio.enabled && !config.transports.http.enabled) {
    throw new ConfigurationError(
      'At least one transport must be enabled. Set MCP_MODE to "stdio", "http", or "both".'
    );
  }

  // Validate HTTP port range
  if (config.transports.http.enabled) {
    if (config.transports.http.port < 1 || config.transports.http.port > 65535) {
      throw new ConfigurationError(
        `Invalid HTTP port: ${config.transports.http.port}. Must be between 1 and 65535.`
      );
    }
  }

  // Validate buffer size
  if (config.transports.stdio.bufferSize < 1024) {
    throw new ConfigurationError(
      `Invalid buffer size: ${config.transports.stdio.bufferSize}. Must be at least 1024 bytes.`
    );
  }

  if (config.transports.stdio.bufferSize > BUFFER_SIZES.STDIO_MAX) {
    throw new ConfigurationError(
      `Invalid buffer size: ${config.transports.stdio.bufferSize}. Must not exceed ${BUFFER_SIZES.STDIO_MAX} bytes.`
    );
  }

  // Validate timeout values
  if (config.transports.stdio.timeout < 1000) {
    throw new ConfigurationError(
      `Invalid timeout: ${config.transports.stdio.timeout}. Must be at least 1000ms.`
    );
  }
}

/**
 * Get a configuration value with a default fallback
 * 
 * @param key - Environment variable key
 * @param defaultValue - Default value if environment variable is not set
 * @returns Configuration value or default
 */
export function getConfigValue(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

/**
 * Get a numeric configuration value with validation
 * 
 * @param key - Environment variable key
 * @param defaultValue - Default value if environment variable is not set
 * @param min - Minimum allowed value
 * @param max - Maximum allowed value
 * @returns Parsed and validated numeric value
 * @throws {ConfigurationError} If value is not a valid number or out of range
 */
export function getNumericConfigValue(
  key: string,
  defaultValue: number,
  min?: number,
  max?: number
): number {
  const value = process.env[key];
  
  if (!value) {
    return defaultValue;
  }

  const parsed = parseInt(value, 10);

  if (isNaN(parsed)) {
    throw new ConfigurationError(
      `Invalid numeric value for ${key}: "${value}". Must be a valid integer.`
    );
  }

  if (min !== undefined && parsed < min) {
    throw new ConfigurationError(
      `Value for ${key} is too small: ${parsed}. Must be at least ${min}.`
    );
  }

  if (max !== undefined && parsed > max) {
    throw new ConfigurationError(
      `Value for ${key} is too large: ${parsed}. Must be at most ${max}.`
    );
  }

  return parsed;
}

/**
 * Get a boolean configuration value
 * 
 * @param key - Environment variable key
 * @param defaultValue - Default value if environment variable is not set
 * @returns Boolean value
 */
export function getBooleanConfigValue(key: string, defaultValue: boolean): boolean {
  const value = process.env[key];
  
  if (!value) {
    return defaultValue;
  }

  const normalized = value.toLowerCase().trim();
  
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
    return true;
  }
  
  if (normalized === 'false' || normalized === '0' || normalized === 'no') {
    return false;
  }

  return defaultValue;
}
