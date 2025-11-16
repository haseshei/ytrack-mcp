/**
 * Unit tests for Configuration Validator
 * 
 * Tests the bulk update configuration validation to ensure all parameters
 * are validated correctly and appropriate error messages are generated.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { validateBulkUpdateConfig, logBulkUpdateConfig, validateAndLogBulkUpdateConfig } from '../../src/performance/config-validator.js';
import { ConfigurationError } from '../../src/config/environment.js';
import type {
  BulkUpdateConcurrencyConfig,
  BulkUpdateBatchingConfig,
  BulkUpdateCachingConfig,
  BulkUpdateConnectionPoolConfig,
  BulkUpdateObservabilityConfig,
} from '../../src/config/bulk-update-constants.js';

describe('Configuration Validator', () => {
  // Valid configuration for testing
  const validConfig = {
    CONCURRENCY: {
      MAX_CONCURRENT: 10,
    } as BulkUpdateConcurrencyConfig,
    BATCHING: {
      BATCH_SIZE: 50,
      INTER_BATCH_DELAY_MS: 200,
      MIN_BATCH_THRESHOLD: 50,
    } as BulkUpdateBatchingConfig,
    CACHING: {
      TTL_MS: 300000,
      MAX_SIZE: 1000,
      CLEANUP_INTERVAL_MS: 60000,
      ENABLED: true,
    } as BulkUpdateCachingConfig,
    CONNECTION_POOL: {
      POOL_SIZE: 10,
      KEEP_ALIVE_TIMEOUT_MS: 60000,
      KEEP_ALIVE_MAX_TIMEOUT_MS: 600000,
      MAX_SOCKETS: 50,
      ENABLED: true,
    } as BulkUpdateConnectionPoolConfig,
    OBSERVABILITY: {
      ENABLE_PERFORMANCE_LOGGING: true,
      ENABLE_METRICS: true,
      METRICS_LOG_INTERVAL_MS: 30000,
    } as BulkUpdateObservabilityConfig,
  };

  describe('Valid Configuration', () => {
    it('should validate a valid configuration without errors', () => {
      const result = validateBulkUpdateConfig(validConfig);
      
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept minimum valid values', () => {
      const minConfig = {
        CONCURRENCY: { MAX_CONCURRENT: 1 } as BulkUpdateConcurrencyConfig,
        BATCHING: {
          BATCH_SIZE: 10,
          INTER_BATCH_DELAY_MS: 0,
          MIN_BATCH_THRESHOLD: 50,
        } as BulkUpdateBatchingConfig,
        CACHING: {
          TTL_MS: 60000,
          MAX_SIZE: 100,
          CLEANUP_INTERVAL_MS: 60000,
          ENABLED: true,
        } as BulkUpdateCachingConfig,
        CONNECTION_POOL: {
          POOL_SIZE: 5,
          KEEP_ALIVE_TIMEOUT_MS: 10000,
          KEEP_ALIVE_MAX_TIMEOUT_MS: 600000,
          MAX_SOCKETS: 50,
          ENABLED: true,
        } as BulkUpdateConnectionPoolConfig,
        OBSERVABILITY: {
          ENABLE_PERFORMANCE_LOGGING: true,
          ENABLE_METRICS: true,
          METRICS_LOG_INTERVAL_MS: 5000,
        } as BulkUpdateObservabilityConfig,
      };

      const result = validateBulkUpdateConfig(minConfig);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept maximum valid values', () => {
      const maxConfig = {
        CONCURRENCY: { MAX_CONCURRENT: 50 } as BulkUpdateConcurrencyConfig,
        BATCHING: {
          BATCH_SIZE: 100,
          INTER_BATCH_DELAY_MS: 5000,
          MIN_BATCH_THRESHOLD: 50,
        } as BulkUpdateBatchingConfig,
        CACHING: {
          TTL_MS: 3600000,
          MAX_SIZE: 10000,
          CLEANUP_INTERVAL_MS: 60000,
          ENABLED: true,
        } as BulkUpdateCachingConfig,
        CONNECTION_POOL: {
          POOL_SIZE: 50,
          KEEP_ALIVE_TIMEOUT_MS: 600000,
          KEEP_ALIVE_MAX_TIMEOUT_MS: 600000,
          MAX_SOCKETS: 50,
          ENABLED: true,
        } as BulkUpdateConnectionPoolConfig,
        OBSERVABILITY: {
          ENABLE_PERFORMANCE_LOGGING: true,
          ENABLE_METRICS: true,
          METRICS_LOG_INTERVAL_MS: 300000,
        } as BulkUpdateObservabilityConfig,
      };

      const result = validateBulkUpdateConfig(maxConfig);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('Invalid Concurrency Configuration', () => {
    it('should reject MAX_CONCURRENT below minimum', () => {
      const invalidConfig = {
        ...validConfig,
        CONCURRENCY: { MAX_CONCURRENT: 0 } as BulkUpdateConcurrencyConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_MAX_CONCURRENT is too small/);
    });

    it('should reject MAX_CONCURRENT above maximum', () => {
      const invalidConfig = {
        ...validConfig,
        CONCURRENCY: { MAX_CONCURRENT: 51 } as BulkUpdateConcurrencyConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_MAX_CONCURRENT is too large/);
    });

    it('should provide helpful error message for invalid MAX_CONCURRENT', () => {
      const invalidConfig = {
        ...validConfig,
        CONCURRENCY: { MAX_CONCURRENT: -5 } as BulkUpdateConcurrencyConfig,
      };

      try {
        validateBulkUpdateConfig(invalidConfig);
        expect.fail('Should have thrown ConfigurationError');
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigurationError);
        expect((error as Error).message).toContain('Must be at least 1');
        expect((error as Error).message).toContain('Default value is 10');
      }
    });
  });

  describe('Invalid Batching Configuration', () => {
    it('should reject BATCH_SIZE below minimum', () => {
      const invalidConfig = {
        ...validConfig,
        BATCHING: {
          ...validConfig.BATCHING,
          BATCH_SIZE: 5,
        } as BulkUpdateBatchingConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_BATCH_SIZE is too small/);
    });

    it('should reject BATCH_SIZE above maximum', () => {
      const invalidConfig = {
        ...validConfig,
        BATCHING: {
          ...validConfig.BATCHING,
          BATCH_SIZE: 150,
        } as BulkUpdateBatchingConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_BATCH_SIZE is too large/);
    });

    it('should reject INTER_BATCH_DELAY_MS below minimum', () => {
      const invalidConfig = {
        ...validConfig,
        BATCHING: {
          ...validConfig.BATCHING,
          INTER_BATCH_DELAY_MS: -1,
        } as BulkUpdateBatchingConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_INTER_BATCH_DELAY_MS is too small/);
    });

    it('should reject INTER_BATCH_DELAY_MS above maximum', () => {
      const invalidConfig = {
        ...validConfig,
        BATCHING: {
          ...validConfig.BATCHING,
          INTER_BATCH_DELAY_MS: 6000,
        } as BulkUpdateBatchingConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_INTER_BATCH_DELAY_MS is too large/);
    });
  });

  describe('Invalid Caching Configuration', () => {
    it('should reject TTL_MS below minimum', () => {
      const invalidConfig = {
        ...validConfig,
        CACHING: {
          ...validConfig.CACHING,
          TTL_MS: 30000,
        } as BulkUpdateCachingConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_CACHE_TTL_MS is too small/);
    });

    it('should reject TTL_MS above maximum', () => {
      const invalidConfig = {
        ...validConfig,
        CACHING: {
          ...validConfig.CACHING,
          TTL_MS: 4000000,
        } as BulkUpdateCachingConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_CACHE_TTL_MS is too large/);
    });

    it('should reject MAX_SIZE below minimum', () => {
      const invalidConfig = {
        ...validConfig,
        CACHING: {
          ...validConfig.CACHING,
          MAX_SIZE: 50,
        } as BulkUpdateCachingConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_CACHE_MAX_SIZE is too small/);
    });

    it('should reject MAX_SIZE above maximum', () => {
      const invalidConfig = {
        ...validConfig,
        CACHING: {
          ...validConfig.CACHING,
          MAX_SIZE: 15000,
        } as BulkUpdateCachingConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_CACHE_MAX_SIZE is too large/);
    });
  });

  describe('Invalid Connection Pool Configuration', () => {
    it('should reject POOL_SIZE below minimum', () => {
      const invalidConfig = {
        ...validConfig,
        CONNECTION_POOL: {
          ...validConfig.CONNECTION_POOL,
          POOL_SIZE: 2,
        } as BulkUpdateConnectionPoolConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_POOL_SIZE is too small/);
    });

    it('should reject POOL_SIZE above maximum', () => {
      const invalidConfig = {
        ...validConfig,
        CONNECTION_POOL: {
          ...validConfig.CONNECTION_POOL,
          POOL_SIZE: 60,
        } as BulkUpdateConnectionPoolConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_POOL_SIZE is too large/);
    });

    it('should reject KEEP_ALIVE_TIMEOUT_MS below minimum', () => {
      const invalidConfig = {
        ...validConfig,
        CONNECTION_POOL: {
          ...validConfig.CONNECTION_POOL,
          KEEP_ALIVE_TIMEOUT_MS: 5000,
        } as BulkUpdateConnectionPoolConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_KEEP_ALIVE_TIMEOUT_MS is too small/);
    });

    it('should reject KEEP_ALIVE_TIMEOUT_MS above maximum', () => {
      const invalidConfig = {
        ...validConfig,
        CONNECTION_POOL: {
          ...validConfig.CONNECTION_POOL,
          KEEP_ALIVE_TIMEOUT_MS: 700000,
        } as BulkUpdateConnectionPoolConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_KEEP_ALIVE_TIMEOUT_MS is too large/);
    });
  });

  describe('Invalid Observability Configuration', () => {
    it('should reject METRICS_LOG_INTERVAL_MS below minimum', () => {
      const invalidConfig = {
        ...validConfig,
        OBSERVABILITY: {
          ...validConfig.OBSERVABILITY,
          METRICS_LOG_INTERVAL_MS: 1000,
        } as BulkUpdateObservabilityConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_METRICS_LOG_INTERVAL_MS is too small/);
    });

    it('should reject METRICS_LOG_INTERVAL_MS above maximum', () => {
      const invalidConfig = {
        ...validConfig,
        OBSERVABILITY: {
          ...validConfig.OBSERVABILITY,
          METRICS_LOG_INTERVAL_MS: 400000,
        } as BulkUpdateObservabilityConfig,
      };

      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
      expect(() => validateBulkUpdateConfig(invalidConfig)).toThrow(/BULK_UPDATE_METRICS_LOG_INTERVAL_MS is too large/);
    });
  });

  describe('Configuration Warnings', () => {
    it('should warn about high concurrency limit', () => {
      const highConcurrencyConfig = {
        ...validConfig,
        CONCURRENCY: { MAX_CONCURRENT: 25 } as BulkUpdateConcurrencyConfig,
      };

      const result = validateBulkUpdateConfig(highConcurrencyConfig);
      expect(result.valid).toBe(true);
      expect(result.warnings.length).toBeGreaterThan(0);
      expect(result.warnings.some(w => w.includes('High concurrency limit'))).toBe(true);
    });

    it('should warn about large batch size', () => {
      const largeBatchConfig = {
        ...validConfig,
        BATCHING: {
          ...validConfig.BATCHING,
          BATCH_SIZE: 80,
        } as BulkUpdateBatchingConfig,
      };

      const result = validateBulkUpdateConfig(largeBatchConfig);
      expect(result.valid).toBe(true);
      expect(result.warnings.some(w => w.includes('Large batch size'))).toBe(true);
    });

    it('should warn about short inter-batch delay', () => {
      const shortDelayConfig = {
        ...validConfig,
        BATCHING: {
          ...validConfig.BATCHING,
          INTER_BATCH_DELAY_MS: 50,
        } as BulkUpdateBatchingConfig,
      };

      const result = validateBulkUpdateConfig(shortDelayConfig);
      expect(result.valid).toBe(true);
      expect(result.warnings.some(w => w.includes('Very short inter-batch delay'))).toBe(true);
    });

    it('should warn about short cache TTL', () => {
      const shortTTLConfig = {
        ...validConfig,
        CACHING: {
          ...validConfig.CACHING,
          TTL_MS: 90000,
        } as BulkUpdateCachingConfig,
      };

      const result = validateBulkUpdateConfig(shortTTLConfig);
      expect(result.valid).toBe(true);
      expect(result.warnings.some(w => w.includes('Short cache TTL'))).toBe(true);
    });

    it('should warn when caching is disabled', () => {
      const noCacheConfig = {
        ...validConfig,
        CACHING: {
          ...validConfig.CACHING,
          ENABLED: false,
        } as BulkUpdateCachingConfig,
      };

      const result = validateBulkUpdateConfig(noCacheConfig);
      expect(result.valid).toBe(true);
      expect(result.warnings.some(w => w.includes('Metadata caching is disabled'))).toBe(true);
    });

    it('should warn when connection pooling is disabled', () => {
      const noPoolConfig = {
        ...validConfig,
        CONNECTION_POOL: {
          ...validConfig.CONNECTION_POOL,
          ENABLED: false,
        } as BulkUpdateConnectionPoolConfig,
      };

      const result = validateBulkUpdateConfig(noPoolConfig);
      expect(result.valid).toBe(true);
      expect(result.warnings.some(w => w.includes('Connection pooling is disabled'))).toBe(true);
    });
  });

  describe('Multiple Errors', () => {
    it('should report all validation errors', () => {
      const multipleErrorsConfig = {
        CONCURRENCY: { MAX_CONCURRENT: 0 } as BulkUpdateConcurrencyConfig,
        BATCHING: {
          BATCH_SIZE: 5,
          INTER_BATCH_DELAY_MS: -1,
          MIN_BATCH_THRESHOLD: 50,
        } as BulkUpdateBatchingConfig,
        CACHING: {
          TTL_MS: 30000,
          MAX_SIZE: 50,
          CLEANUP_INTERVAL_MS: 60000,
          ENABLED: true,
        } as BulkUpdateCachingConfig,
        CONNECTION_POOL: {
          POOL_SIZE: 2,
          KEEP_ALIVE_TIMEOUT_MS: 5000,
          KEEP_ALIVE_MAX_TIMEOUT_MS: 600000,
          MAX_SOCKETS: 50,
          ENABLED: true,
        } as BulkUpdateConnectionPoolConfig,
        OBSERVABILITY: {
          ENABLE_PERFORMANCE_LOGGING: true,
          ENABLE_METRICS: true,
          METRICS_LOG_INTERVAL_MS: 1000,
        } as BulkUpdateObservabilityConfig,
      };

      try {
        validateBulkUpdateConfig(multipleErrorsConfig);
        expect.fail('Should have thrown ConfigurationError');
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigurationError);
        const message = (error as Error).message;
        
        // Should contain multiple error messages
        expect(message).toContain('MAX_CONCURRENT');
        expect(message).toContain('BATCH_SIZE');
        expect(message).toContain('INTER_BATCH_DELAY_MS');
        expect(message).toContain('TTL_MS');
        expect(message).toContain('MAX_SIZE');
        expect(message).toContain('POOL_SIZE');
        expect(message).toContain('KEEP_ALIVE_TIMEOUT_MS');
        expect(message).toContain('METRICS_LOG_INTERVAL_MS');
      }
    });
  });

  describe('Default Value Handling', () => {
    it('should include default values in error messages', () => {
      const invalidConfig = {
        ...validConfig,
        CONCURRENCY: { MAX_CONCURRENT: 100 } as BulkUpdateConcurrencyConfig,
      };

      try {
        validateBulkUpdateConfig(invalidConfig);
        expect.fail('Should have thrown ConfigurationError');
      } catch (error) {
        expect((error as Error).message).toContain('Default value is 10');
      }
    });
  });

  describe('Configuration Logging', () => {
    it('should log configuration without throwing', () => {
      const fullConfig = {
        ...validConfig,
        RESPONSE: { DEFAULT_FORMAT: 'detailed' as const },
      };

      // Should not throw
      expect(() => logBulkUpdateConfig(fullConfig)).not.toThrow();
    });
  });

  describe('Validate and Log', () => {
    it('should validate and log valid configuration', () => {
      const fullConfig = {
        ...validConfig,
        RESPONSE: { DEFAULT_FORMAT: 'detailed' as const },
      };

      // Should not throw
      expect(() => validateAndLogBulkUpdateConfig(fullConfig)).not.toThrow();
    });

    it('should throw on invalid configuration', () => {
      const invalidConfig = {
        ...validConfig,
        CONCURRENCY: { MAX_CONCURRENT: 0 } as BulkUpdateConcurrencyConfig,
        RESPONSE: { DEFAULT_FORMAT: 'detailed' as const },
      };

      expect(() => validateAndLogBulkUpdateConfig(invalidConfig)).toThrow(ConfigurationError);
    });
  });
});
