/**
 * Configuration module exports
 * 
 * This module provides centralized access to all configuration constants
 * and environment loading utilities.
 */

// Export all constants
export {
  TIMEOUTS,
  BUFFER_SIZES,
  LIMITS,
  NETWORK,
  RETRY,
  JSONRPC_ERRORS,
  HTTP_STATUS,
  RATE_LIMIT,
  VALIDATION,
  TIME,
} from './constants.js';

// Export environment configuration
export {
  LogLevel,
  type TransportConfig,
  type ServerConfig,
  ConfigurationError,
  loadConfig,
  validateConfig,
  getConfigValue,
  getNumericConfigValue,
  getBooleanConfigValue,
} from './environment.js';

// Export bulk update configuration
export {
  BULK_UPDATE_CONCURRENCY,
  BULK_UPDATE_BATCHING,
  BULK_UPDATE_CACHING,
  BULK_UPDATE_CONNECTION_POOL,
  BULK_UPDATE_RESPONSE,
  BULK_UPDATE_OBSERVABILITY,
  BULK_UPDATE_CONFIG,
  type BulkUpdateConcurrencyConfig,
  type BulkUpdateBatchingConfig,
  type BulkUpdateCachingConfig,
  type BulkUpdateConnectionPoolConfig,
  type BulkUpdateResponseConfig,
  type BulkUpdateObservabilityConfig,
  type BulkUpdateConfigType,
} from './bulk-update-constants.js';
