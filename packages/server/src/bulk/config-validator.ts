/**
 * Configuration Validation for Bulk Update Performance
 * 
 * This module provides validation for bulk update configuration parameters
 * to ensure all values are within acceptable ranges and provide clear error
 * messages with suggestions when configuration is invalid.
 */

import { ConfigurationError } from '../config/environment.js';
import { createLogger, LogLevel } from '../logging/logger.js';
import type {
  BulkUpdateConcurrencyConfig,
  BulkUpdateBatchingConfig,
  BulkUpdateCachingConfig,
  BulkUpdateConnectionPoolConfig,
  BulkUpdateObservabilityConfig,
} from '../config/bulk-update-constants.js';

const logger = createLogger('ConfigValidator', LogLevel.INFO);

/**
 * Configuration validation ranges
 */
const VALIDATION_RANGES = {
  CONCURRENCY: {
    MAX_CONCURRENT: { min: 1, max: 50, default: 10 },
  },
  BATCHING: {
    BATCH_SIZE: { min: 10, max: 100, default: 50 },
    INTER_BATCH_DELAY_MS: { min: 0, max: 5000, default: 200 },
  },
  CACHING: {
    TTL_MS: { min: 60000, max: 3600000, default: 300000 },
    MAX_SIZE: { min: 100, max: 10000, default: 1000 },
  },
  CONNECTION_POOL: {
    POOL_SIZE: { min: 5, max: 50, default: 10 },
    KEEP_ALIVE_TIMEOUT_MS: { min: 10000, max: 600000, default: 60000 },
  },
  OBSERVABILITY: {
    METRICS_LOG_INTERVAL_MS: { min: 5000, max: 300000, default: 30000 },
  },
} as const;

/**
 * Validation result for a single configuration parameter
 */
interface ValidationResult {
  valid: boolean;
  parameter: string;
  value: number;
  error?: string;
  suggestion?: string;
}

/**
 * Complete validation result for all bulk update configuration
 */
export interface BulkUpdateConfigValidationResult {
  valid: boolean;
  errors: ValidationResult[];
  warnings: string[];
}

/**
 * Validate a numeric configuration value against its allowed range
 * 
 * @param parameter - Name of the configuration parameter
 * @param value - Value to validate
 * @param min - Minimum allowed value
 * @param max - Maximum allowed value
 * @param defaultValue - Default value for the parameter
 * @returns Validation result with error and suggestion if invalid
 */
function validateNumericValue(
  parameter: string,
  value: number,
  min: number,
  max: number,
  defaultValue: number
): ValidationResult {
  if (value < min) {
    return {
      valid: false,
      parameter,
      value,
      error: `${parameter} is too small: ${value}. Must be at least ${min}.`,
      suggestion: `Set ${parameter} to at least ${min}. Default value is ${defaultValue}.`,
    };
  }

  if (value > max) {
    return {
      valid: false,
      parameter,
      value,
      error: `${parameter} is too large: ${value}. Must be at most ${max}.`,
      suggestion: `Set ${parameter} to at most ${max}. Default value is ${defaultValue}.`,
    };
  }

  return {
    valid: true,
    parameter,
    value,
  };
}

/**
 * Validate concurrency configuration
 * 
 * @param config - Concurrency configuration to validate
 * @returns Array of validation results for invalid parameters
 */
function validateConcurrencyConfig(config: BulkUpdateConcurrencyConfig): ValidationResult[] {
  const errors: ValidationResult[] = [];
  const ranges = VALIDATION_RANGES.CONCURRENCY;

  const maxConcurrentResult = validateNumericValue(
    'BULK_UPDATE_MAX_CONCURRENT',
    config.MAX_CONCURRENT,
    ranges.MAX_CONCURRENT.min,
    ranges.MAX_CONCURRENT.max,
    ranges.MAX_CONCURRENT.default
  );

  if (!maxConcurrentResult.valid) {
    errors.push(maxConcurrentResult);
  }

  return errors;
}

/**
 * Validate batching configuration
 * 
 * @param config - Batching configuration to validate
 * @returns Array of validation results for invalid parameters
 */
function validateBatchingConfig(config: BulkUpdateBatchingConfig): ValidationResult[] {
  const errors: ValidationResult[] = [];
  const ranges = VALIDATION_RANGES.BATCHING;

  const batchSizeResult = validateNumericValue(
    'BULK_UPDATE_BATCH_SIZE',
    config.BATCH_SIZE,
    ranges.BATCH_SIZE.min,
    ranges.BATCH_SIZE.max,
    ranges.BATCH_SIZE.default
  );

  if (!batchSizeResult.valid) {
    errors.push(batchSizeResult);
  }

  const delayResult = validateNumericValue(
    'BULK_UPDATE_INTER_BATCH_DELAY_MS',
    config.INTER_BATCH_DELAY_MS,
    ranges.INTER_BATCH_DELAY_MS.min,
    ranges.INTER_BATCH_DELAY_MS.max,
    ranges.INTER_BATCH_DELAY_MS.default
  );

  if (!delayResult.valid) {
    errors.push(delayResult);
  }

  return errors;
}

/**
 * Validate caching configuration
 * 
 * @param config - Caching configuration to validate
 * @returns Array of validation results for invalid parameters
 */
function validateCachingConfig(config: BulkUpdateCachingConfig): ValidationResult[] {
  const errors: ValidationResult[] = [];
  const ranges = VALIDATION_RANGES.CACHING;

  const ttlResult = validateNumericValue(
    'BULK_UPDATE_CACHE_TTL_MS',
    config.TTL_MS,
    ranges.TTL_MS.min,
    ranges.TTL_MS.max,
    ranges.TTL_MS.default
  );

  if (!ttlResult.valid) {
    errors.push(ttlResult);
  }

  const maxSizeResult = validateNumericValue(
    'BULK_UPDATE_CACHE_MAX_SIZE',
    config.MAX_SIZE,
    ranges.MAX_SIZE.min,
    ranges.MAX_SIZE.max,
    ranges.MAX_SIZE.default
  );

  if (!maxSizeResult.valid) {
    errors.push(maxSizeResult);
  }

  return errors;
}

/**
 * Validate connection pool configuration
 * 
 * @param config - Connection pool configuration to validate
 * @returns Array of validation results for invalid parameters
 */
function validateConnectionPoolConfig(config: BulkUpdateConnectionPoolConfig): ValidationResult[] {
  const errors: ValidationResult[] = [];
  const ranges = VALIDATION_RANGES.CONNECTION_POOL;

  const poolSizeResult = validateNumericValue(
    'BULK_UPDATE_POOL_SIZE',
    config.POOL_SIZE,
    ranges.POOL_SIZE.min,
    ranges.POOL_SIZE.max,
    ranges.POOL_SIZE.default
  );

  if (!poolSizeResult.valid) {
    errors.push(poolSizeResult);
  }

  const keepAliveResult = validateNumericValue(
    'BULK_UPDATE_KEEP_ALIVE_TIMEOUT_MS',
    config.KEEP_ALIVE_TIMEOUT_MS,
    ranges.KEEP_ALIVE_TIMEOUT_MS.min,
    ranges.KEEP_ALIVE_TIMEOUT_MS.max,
    ranges.KEEP_ALIVE_TIMEOUT_MS.default
  );

  if (!keepAliveResult.valid) {
    errors.push(keepAliveResult);
  }

  return errors;
}

/**
 * Validate observability configuration
 * 
 * @param config - Observability configuration to validate
 * @returns Array of validation results for invalid parameters
 */
function validateObservabilityConfig(config: BulkUpdateObservabilityConfig): ValidationResult[] {
  const errors: ValidationResult[] = [];
  const ranges = VALIDATION_RANGES.OBSERVABILITY;

  const metricsIntervalResult = validateNumericValue(
    'BULK_UPDATE_METRICS_LOG_INTERVAL_MS',
    config.METRICS_LOG_INTERVAL_MS,
    ranges.METRICS_LOG_INTERVAL_MS.min,
    ranges.METRICS_LOG_INTERVAL_MS.max,
    ranges.METRICS_LOG_INTERVAL_MS.default
  );

  if (!metricsIntervalResult.valid) {
    errors.push(metricsIntervalResult);
  }

  return errors;
}

/**
 * Validate complete bulk update configuration
 * 
 * This function validates all bulk update configuration parameters and returns
 * a comprehensive validation result with all errors and warnings.
 * 
 * @param config - Complete bulk update configuration
 * @returns Validation result with all errors and warnings
 * @throws {ConfigurationError} If any configuration parameter is invalid
 */
export function validateBulkUpdateConfig(config: {
  CONCURRENCY: BulkUpdateConcurrencyConfig;
  BATCHING: BulkUpdateBatchingConfig;
  CACHING: BulkUpdateCachingConfig;
  CONNECTION_POOL: BulkUpdateConnectionPoolConfig;
  OBSERVABILITY: BulkUpdateObservabilityConfig;
}): BulkUpdateConfigValidationResult {
  const errors: ValidationResult[] = [];
  const warnings: string[] = [];

  // Validate each configuration section
  errors.push(...validateConcurrencyConfig(config.CONCURRENCY));
  errors.push(...validateBatchingConfig(config.BATCHING));
  errors.push(...validateCachingConfig(config.CACHING));
  errors.push(...validateConnectionPoolConfig(config.CONNECTION_POOL));
  errors.push(...validateObservabilityConfig(config.OBSERVABILITY));

  // Add warnings for potentially problematic configurations
  if (config.CONCURRENCY.MAX_CONCURRENT > 20) {
    warnings.push(
      `High concurrency limit (${config.CONCURRENCY.MAX_CONCURRENT}). ` +
      `This may overwhelm the YouTrack server. Consider using 10-15 for most deployments.`
    );
  }

  if (config.BATCHING.BATCH_SIZE > 75) {
    warnings.push(
      `Large batch size (${config.BATCHING.BATCH_SIZE}). ` +
      `This may cause memory issues with large updates. Consider using 50 or less.`
    );
  }

  if (config.BATCHING.INTER_BATCH_DELAY_MS < 100) {
    warnings.push(
      `Very short inter-batch delay (${config.BATCHING.INTER_BATCH_DELAY_MS}ms). ` +
      `This may not give the server enough time to recover between batches. Consider at least 100ms.`
    );
  }

  if (config.CACHING.TTL_MS < 120000) {
    warnings.push(
      `Short cache TTL (${config.CACHING.TTL_MS}ms). ` +
      `This may result in frequent cache misses. Consider at least 2 minutes (120000ms).`
    );
  }

  if (!config.CACHING.ENABLED) {
    warnings.push(
      'Metadata caching is disabled. This will result in more API calls and slower performance.'
    );
  }

  if (!config.CONNECTION_POOL.ENABLED) {
    warnings.push(
      'Connection pooling is disabled. This will result in more connection overhead and slower performance.'
    );
  }

  // If there are errors, throw a ConfigurationError with all details
  if (errors.length > 0) {
    const errorMessages = errors.map(e => e.error).join('\n');
    const suggestions = errors.map(e => e.suggestion).join('\n');
    
    throw new ConfigurationError(
      `Bulk update configuration validation failed:\n\n${errorMessages}\n\nSuggestions:\n${suggestions}`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Log bulk update configuration on server startup
 * 
 * This function logs the active bulk update configuration in a structured format
 * for troubleshooting and monitoring purposes.
 * 
 * @param config - Complete bulk update configuration
 */
export function logBulkUpdateConfig(config: {
  CONCURRENCY: BulkUpdateConcurrencyConfig;
  BATCHING: BulkUpdateBatchingConfig;
  CACHING: BulkUpdateCachingConfig;
  CONNECTION_POOL: BulkUpdateConnectionPoolConfig;
  RESPONSE: { DEFAULT_FORMAT: 'compact' | 'detailed' };
  OBSERVABILITY: BulkUpdateObservabilityConfig;
}): void {
  logger.info('Bulk Update Configuration', {
    concurrency: {
      maxConcurrent: config.CONCURRENCY.MAX_CONCURRENT,
    },
    batching: {
      batchSize: config.BATCHING.BATCH_SIZE,
      interBatchDelayMs: config.BATCHING.INTER_BATCH_DELAY_MS,
      minBatchThreshold: config.BATCHING.MIN_BATCH_THRESHOLD,
    },
    caching: {
      enabled: config.CACHING.ENABLED,
      ttlMs: config.CACHING.TTL_MS,
      maxSize: config.CACHING.MAX_SIZE,
      cleanupIntervalMs: config.CACHING.CLEANUP_INTERVAL_MS,
    },
    connectionPool: {
      enabled: config.CONNECTION_POOL.ENABLED,
      poolSize: config.CONNECTION_POOL.POOL_SIZE,
      keepAliveTimeoutMs: config.CONNECTION_POOL.KEEP_ALIVE_TIMEOUT_MS,
      keepAliveMaxTimeoutMs: config.CONNECTION_POOL.KEEP_ALIVE_MAX_TIMEOUT_MS,
      maxSockets: config.CONNECTION_POOL.MAX_SOCKETS,
    },
    response: {
      defaultFormat: config.RESPONSE.DEFAULT_FORMAT,
    },
    observability: {
      performanceLogging: config.OBSERVABILITY.ENABLE_PERFORMANCE_LOGGING,
      metrics: config.OBSERVABILITY.ENABLE_METRICS,
      metricsLogIntervalMs: config.OBSERVABILITY.METRICS_LOG_INTERVAL_MS,
    },
  });
}

/**
 * Validate and log bulk update configuration on server startup
 * 
 * This is the main entry point for configuration validation and logging.
 * It should be called during server initialization.
 * 
 * @param config - Complete bulk update configuration
 * @throws {ConfigurationError} If configuration is invalid
 */
export function validateAndLogBulkUpdateConfig(config: {
  CONCURRENCY: BulkUpdateConcurrencyConfig;
  BATCHING: BulkUpdateBatchingConfig;
  CACHING: BulkUpdateCachingConfig;
  CONNECTION_POOL: BulkUpdateConnectionPoolConfig;
  RESPONSE: { DEFAULT_FORMAT: 'compact' | 'detailed' };
  OBSERVABILITY: BulkUpdateObservabilityConfig;
}): void {
  // Validate configuration (throws on error)
  const validationResult = validateBulkUpdateConfig(config);

  // Log warnings if any
  if (validationResult.warnings.length > 0) {
    validationResult.warnings.forEach(warning => {
      logger.warn('Configuration Warning', { warning });
    });
  }

  // Log the configuration
  logBulkUpdateConfig(config);

  logger.info('Bulk update configuration validated successfully');
}
