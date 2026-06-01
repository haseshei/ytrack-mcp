// Integration tests for retry logic and structured logging
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { withRetry, isRetryableError, RetryableOperation } from '../../src/youtrack/retry.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';
import { RETRY } from '../../src/config/constants.js';

describe('Retry Logic Integration Tests', () => {
  let logger: any;
  let logSpy: any;

  beforeEach(() => {
    // Create a logger with spied methods
    logSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logger = createLogger('RetryTest', LogLevel.DEBUG);
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  describe('withRetry function', () => {
    it('should succeed on first attempt without retrying', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        return 'success';
      };

      const result = await withRetry(operation, {}, logger);

      expect(result).toBe('success');
      expect(attempts).toBe(1);
    });

    it('should retry on transient failures and eventually succeed', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error('ECONNREFUSED');
        }
        return 'success';
      };

      const result = await withRetry(
        operation,
        { maxAttempts: 3, initialDelay: 10, maxDelay: 100 },
        logger
      );

      expect(result).toBe('success');
      expect(attempts).toBe(3);
    });

    it('should throw after exhausting all retry attempts', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        throw new Error('ECONNREFUSED');
      };

      await expect(
        withRetry(
          operation,
          { maxAttempts: 3, initialDelay: 10, maxDelay: 100 },
          logger
        )
      ).rejects.toThrow('ECONNREFUSED');

      expect(attempts).toBe(3);
    });

    it('should use default retry configuration from constants', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        if (attempts < 2) {
          throw new Error('YouTrack API Error 503');
        }
        return 'success';
      };

      const result = await withRetry(operation, {}, logger);

      expect(result).toBe('success');
      expect(attempts).toBe(2);
    });

    it('should not retry non-retryable errors', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        throw new Error('YouTrack API Error 400: Bad Request');
      };

      await expect(
        withRetry(operation, {}, logger)
      ).rejects.toThrow('Bad Request');

      expect(attempts).toBe(1); // Should not retry
    });

    it('should respect custom shouldRetry function', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        throw new Error('CUSTOM_ERROR');
      };

      const shouldRetry = (error: any) => {
        return error.message.includes('CUSTOM_ERROR');
      };

      await expect(
        withRetry(
          operation,
          { maxAttempts: 2, initialDelay: 10, shouldRetry },
          logger
        )
      ).rejects.toThrow('CUSTOM_ERROR');

      expect(attempts).toBe(2); // Should retry with custom logic
    });
  });

  describe('isRetryableError function', () => {
    it('should identify network errors as retryable', () => {
      expect(isRetryableError(new Error('ECONNREFUSED'))).toBe(true);
      expect(isRetryableError(new Error('ENOTFOUND'))).toBe(true);
      expect(isRetryableError(new Error('ETIMEDOUT'))).toBe(true);
      expect(isRetryableError(new Error('ECONNRESET'))).toBe(true);
      expect(isRetryableError(new Error('EHOSTUNREACH'))).toBe(true);
    });

    it('should identify 5xx errors as retryable', () => {
      expect(isRetryableError(new Error('YouTrack API Error 500'))).toBe(true);
      expect(isRetryableError(new Error('YouTrack API Error 502'))).toBe(true);
      expect(isRetryableError(new Error('YouTrack API Error 503'))).toBe(true);
      expect(isRetryableError(new Error('YouTrack API Error 504'))).toBe(true);
    });

    it('should identify rate limit errors as retryable', () => {
      expect(isRetryableError(new Error('YouTrack API Error 429'))).toBe(true);
    });

    it('should identify 4xx client errors as non-retryable', () => {
      expect(isRetryableError(new Error('YouTrack API Error 400'))).toBe(false);
      expect(isRetryableError(new Error('YouTrack API Error 401'))).toBe(false);
      expect(isRetryableError(new Error('YouTrack API Error 403'))).toBe(false);
      expect(isRetryableError(new Error('YouTrack API Error 404'))).toBe(false);
    });

    it('should handle non-Error objects', () => {
      expect(isRetryableError('ECONNREFUSED')).toBe(true);
      expect(isRetryableError({ message: 'ETIMEDOUT' })).toBe(true);
      expect(isRetryableError(null)).toBe(false);
    });
  });

  describe('RetryableOperation class', () => {
    it('should apply exponential backoff', async () => {
      const delays: number[] = [];
      let attempts = 0;

      const operation = async () => {
        attempts++;
        throw new Error('ECONNREFUSED');
      };

      const retryable = new RetryableOperation(
        operation,
        {
          maxAttempts: 3,
          initialDelay: 100,
          maxDelay: 1000,
          backoffMultiplier: 2,
          jitterFactor: 0,
        },
        logger
      );

      const startTime = Date.now();
      
      try {
        await retryable.execute();
      } catch (error) {
        // Expected to fail
      }

      const totalTime = Date.now() - startTime;

      // Should have waited approximately 100ms + 200ms = 300ms
      // (first retry after 100ms, second retry after 200ms)
      expect(totalTime).toBeGreaterThanOrEqual(250);
      expect(totalTime).toBeLessThan(500);
      expect(attempts).toBe(3);
    });

    it('should apply jitter to delays', async () => {
      const delays: number[] = [];
      let attempts = 0;

      const operation = async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error('ECONNREFUSED');
        }
        return 'success';
      };

      const retryable = new RetryableOperation(
        operation,
        {
          maxAttempts: 3,
          initialDelay: 100,
          maxDelay: 1000,
          backoffMultiplier: 2,
          jitterFactor: 0.5, // 50% jitter
        },
        logger
      );

      const result = await retryable.execute();

      expect(result).toBe('success');
      expect(attempts).toBe(3);
    });

    it('should respect maxDelay cap', async () => {
      let attempts = 0;

      const operation = async () => {
        attempts++;
        throw new Error('ECONNREFUSED');
      };

      const retryable = new RetryableOperation(
        operation,
        {
          maxAttempts: 5,
          initialDelay: 100,
          maxDelay: 200, // Cap at 200ms
          backoffMultiplier: 10, // Would normally grow very fast
          jitterFactor: 0,
        },
        logger
      );

      const startTime = Date.now();
      
      try {
        await retryable.execute();
      } catch (error) {
        // Expected to fail
      }

      const totalTime = Date.now() - startTime;

      // Should have waited: 100ms + 200ms + 200ms + 200ms = 700ms
      // (capped at maxDelay after first retry)
      expect(totalTime).toBeGreaterThanOrEqual(650);
      expect(totalTime).toBeLessThan(900);
      expect(attempts).toBe(5);
    });
  });

  describe('Configuration constants integration', () => {
    it('should use RETRY constants as defaults', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        throw new Error('ECONNREFUSED');
      };

      await expect(
        withRetry(operation, {}, logger)
      ).rejects.toThrow('ECONNREFUSED');

      // Should use RETRY.MAX_ATTEMPTS from constants
      expect(attempts).toBe(RETRY.MAX_ATTEMPTS);
    });

    it('should allow overriding default constants', async () => {
      let attempts = 0;
      const operation = async () => {
        attempts++;
        throw new Error('ECONNREFUSED');
      };

      await expect(
        withRetry(
          operation,
          { maxAttempts: 5 }, // Override default
          logger
        )
      ).rejects.toThrow('ECONNREFUSED');

      expect(attempts).toBe(5);
    });
  });
});

describe('Structured Logging Integration Tests', () => {
  let logSpy: any;

  beforeEach(() => {
    logSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  describe('Logger with different log levels', () => {
    it('should filter logs based on log level', () => {
      const logger = createLogger('TestComponent', LogLevel.WARN);

      logger.debug('Debug message');
      logger.info('Info message');
      logger.warn('Warning message');
      logger.error('Error message');

      // Should only log WARN and ERROR
      expect(logSpy).toHaveBeenCalledTimes(2);
    });

    it('should include all logs at DEBUG level', () => {
      const logger = createLogger('TestComponent', LogLevel.DEBUG);

      logger.debug('Debug message');
      logger.info('Info message');
      logger.warn('Warning message');
      logger.error('Error message');

      // Should log all 4 messages
      expect(logSpy).toHaveBeenCalledTimes(4);
    });

    it('should only log errors at ERROR level', () => {
      const logger = createLogger('TestComponent', LogLevel.ERROR);

      logger.debug('Debug message');
      logger.info('Info message');
      logger.warn('Warning message');
      logger.error('Error message');

      // Should only log ERROR
      expect(logSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('Structured log format', () => {
    it('should output JSON-formatted logs', () => {
      const logger = createLogger('TestComponent', LogLevel.INFO);

      logger.info('Test message', { key: 'value' });

      expect(logSpy).toHaveBeenCalled();
      const logCall = logSpy.mock.calls[0][0];
      
      // Should be valid JSON
      const parsed = JSON.parse(logCall);
      expect(parsed.level).toBe('INFO');
      expect(parsed.message).toBe('Test message');
      expect(parsed.component).toBe('TestComponent');
      expect(parsed.key).toBe('value');
      expect(parsed.timestamp).toBeDefined();
    });

    it('should include context in log entries', () => {
      const logger = createLogger('TestComponent', LogLevel.INFO);

      logger.error('Operation failed', {
        operation: 'fetchData',
        error: 'Network timeout',
        retryAttempt: 2
      });

      const logCall = logSpy.mock.calls[0][0];
      const parsed = JSON.parse(logCall);
      
      expect(parsed.operation).toBe('fetchData');
      expect(parsed.error).toBe('Network timeout');
      expect(parsed.retryAttempt).toBe(2);
    });
  });

  describe('Retry logic with structured logging', () => {
    it('should log retry attempts with context', async () => {
      const logger = createLogger('RetryTest', LogLevel.WARN);
      let attempts = 0;

      const operation = async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error('ECONNREFUSED');
        }
        return 'success';
      };

      await withRetry(
        operation,
        { maxAttempts: 3, initialDelay: 10 },
        logger
      );

      // Should have logged 2 retry warnings (not the successful 3rd attempt)
      expect(logSpy).toHaveBeenCalledTimes(2);
      
      const firstLog = JSON.parse(logSpy.mock.calls[0][0]);
      expect(firstLog.level).toBe('WARN');
      expect(firstLog.message).toContain('retrying');
      expect(firstLog.attempt).toBe(1);
      expect(firstLog.maxAttempts).toBe(3);
    });

    it('should log final failure with error level', async () => {
      const logger = createLogger('RetryTest', LogLevel.ERROR);
      let attempts = 0;

      const operation = async () => {
        attempts++;
        throw new Error('ECONNREFUSED');
      };

      await expect(
        withRetry(
          operation,
          { maxAttempts: 2, initialDelay: 10 },
          logger
        )
      ).rejects.toThrow('ECONNREFUSED');

      // Should have logged the final error
      const logs = logSpy.mock.calls.map((call: any) => JSON.parse(call[0]));
      const errorLogs = logs.filter((log: any) => log.level === 'ERROR');
      
      expect(errorLogs.length).toBeGreaterThan(0);
      expect(errorLogs[errorLogs.length - 1].message).toContain('exhausted');
    });
  });
});
