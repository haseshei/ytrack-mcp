/**
 * Bulk Update Performance Configuration Constants
 * 
 * This module provides configuration constants for the bulk update optimization
 * features including concurrency control, batching, caching, and connection pooling.
 */

import { getNumericConfigValue, getBooleanConfigValue } from './environment.js';

/**
 * Concurrency control configuration
 * Controls the maximum number of simultaneous API requests during bulk updates
 */
export const BULK_UPDATE_CONCURRENCY = {
  /** Maximum number of concurrent API requests (default: 10, range: 1-50) */
  MAX_CONCURRENT: getNumericConfigValue('BULK_UPDATE_MAX_CONCURRENT', 10, 1, 50),
} as const;

/**
 * Batch processing configuration
 * Controls how large update operations are divided into smaller batches
 */
export const BULK_UPDATE_BATCHING = {
  /** Number of issues per batch (default: 50, range: 10-100) */
  BATCH_SIZE: getNumericConfigValue('BULK_UPDATE_BATCH_SIZE', 50, 10, 100),
  
  /** Delay between batches in milliseconds (default: 200ms, range: 0-5000ms) */
  INTER_BATCH_DELAY_MS: getNumericConfigValue('BULK_UPDATE_INTER_BATCH_DELAY_MS', 200, 0, 5000),
  
  /** Minimum number of issues to trigger batching (default: 50) */
  MIN_BATCH_THRESHOLD: 50,
} as const;

/**
 * Metadata caching configuration
 * Controls caching of project metadata (bundles, states, fields)
 */
export const BULK_UPDATE_CACHING = {
  /** Cache time-to-live in milliseconds (default: 5 minutes, range: 1-60 minutes) */
  TTL_MS: getNumericConfigValue('BULK_UPDATE_CACHE_TTL_MS', 300000, 60000, 3600000),
  
  /** Maximum number of cache entries (default: 1000, range: 100-10000) */
  MAX_SIZE: getNumericConfigValue('BULK_UPDATE_CACHE_MAX_SIZE', 1000, 100, 10000),
  
  /** Interval for cleaning up expired cache entries in milliseconds (default: 1 minute) */
  CLEANUP_INTERVAL_MS: 60000,
  
  /** Enable metadata caching (default: true) */
  ENABLED: getBooleanConfigValue('BULK_UPDATE_CACHE_ENABLED', true),
} as const;

/**
 * Connection pool configuration
 * Controls HTTP connection reuse and pooling
 */
export const BULK_UPDATE_CONNECTION_POOL = {
  /** Number of connections to maintain in the pool (default: 10, range: 5-50) */
  POOL_SIZE: getNumericConfigValue('BULK_UPDATE_POOL_SIZE', 10, 5, 50),
  
  /** Keep-alive timeout for idle connections in milliseconds (default: 1 minute, range: 10s-10min) */
  KEEP_ALIVE_TIMEOUT_MS: getNumericConfigValue('BULK_UPDATE_KEEP_ALIVE_TIMEOUT_MS', 60000, 10000, 600000),
  
  /** Maximum keep-alive timeout in milliseconds (default: 10 minutes) */
  KEEP_ALIVE_MAX_TIMEOUT_MS: 600000,
  
  /** Maximum number of sockets per host (default: 50) */
  MAX_SOCKETS: 50,
  
  /** Enable connection pooling (default: true) */
  ENABLED: getBooleanConfigValue('BULK_UPDATE_POOL_ENABLED', true),
} as const;

/**
 * Response optimization configuration
 * Controls response format and verbosity
 */
export const BULK_UPDATE_RESPONSE = {
  /** Default response format: 'compact' or 'detailed' (default: 'detailed' for backward compatibility) */
  DEFAULT_FORMAT: (process.env.BULK_UPDATE_DEFAULT_RESPONSE_FORMAT?.toLowerCase() === 'compact' 
    ? 'compact' 
    : 'detailed') as 'compact' | 'detailed',
} as const;

/**
 * Observability and metrics configuration
 * Controls logging and metrics collection
 */
export const BULK_UPDATE_OBSERVABILITY = {
  /** Enable detailed performance logging (default: true) */
  ENABLE_PERFORMANCE_LOGGING: getBooleanConfigValue('BULK_UPDATE_ENABLE_PERFORMANCE_LOGGING', true),
  
  /** Enable metrics collection (default: true) */
  ENABLE_METRICS: getBooleanConfigValue('BULK_UPDATE_ENABLE_METRICS', true),
  
  /** Interval for logging concurrency metrics in milliseconds (default: 30 seconds) */
  METRICS_LOG_INTERVAL_MS: getNumericConfigValue('BULK_UPDATE_METRICS_LOG_INTERVAL_MS', 30000, 5000, 300000),
} as const;

/**
 * Complete bulk update configuration
 * Aggregates all bulk update configuration sections
 */
export const BULK_UPDATE_CONFIG = {
  CONCURRENCY: BULK_UPDATE_CONCURRENCY,
  BATCHING: BULK_UPDATE_BATCHING,
  CACHING: BULK_UPDATE_CACHING,
  CONNECTION_POOL: BULK_UPDATE_CONNECTION_POOL,
  RESPONSE: BULK_UPDATE_RESPONSE,
  OBSERVABILITY: BULK_UPDATE_OBSERVABILITY,
} as const;

/**
 * Type definitions for bulk update configuration
 */
export type BulkUpdateConcurrencyConfig = typeof BULK_UPDATE_CONCURRENCY;
export type BulkUpdateBatchingConfig = typeof BULK_UPDATE_BATCHING;
export type BulkUpdateCachingConfig = typeof BULK_UPDATE_CACHING;
export type BulkUpdateConnectionPoolConfig = typeof BULK_UPDATE_CONNECTION_POOL;
export type BulkUpdateResponseConfig = typeof BULK_UPDATE_RESPONSE;
export type BulkUpdateObservabilityConfig = typeof BULK_UPDATE_OBSERVABILITY;
export type BulkUpdateConfigType = typeof BULK_UPDATE_CONFIG;
