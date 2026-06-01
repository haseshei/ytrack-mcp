/**
 * Unit tests for retry logic module
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  RetryableOperation,
  withRetry,
  isRetryableError,
  type RetryOptions,
} from '../../src/youtrack/retry.js';
import { createLogger, LogLevel } from '../../src/logging/index.js';
import { RETRY } from '../../src/config/index.js';

describe('isRetryableError', () => {
  it('should return true for ECONNREFUSED errors', () => {
    const error = new Error('Connection failed: ECONNREFUSED');
    expect(isRetryableError(error)).toBe(true);
  });

  it('should return true for ENOTFOUND errors', () => {
    const error = new Error('DNS lookup failed: ENOTFOUND');
    expect(isRetryableError(error)).toBe(true);
  });

  it('should return true for ETIMEDOUT errors', () => {
    const error = new Error('Request timeout: ETIMEDOUT');
    expect(isRetryableError(error)).toBe(true);
  });

  it('should return true for ECONNRESET errors', () => {
    const error = new Error('Connection reset: ECONNRESET');
    expect(isRetryableError(error)).toBe(true);
  });

  it('should return true for 5xx server errors', () => {
    const error = new Error('YouTrack API Error 500: Internal Server Error');
    expect(isRetryableError(error)).toBe(true);
  });

  it('should return true for 429 rate limit errors', () => {
    const error = new Error('YouTrack API Error 429: Too Many Requests');
    expect(isRetryableError(error)).toBe(true);
  });

  it('should return true for 502 bad gateway errors', () => {
    const error = new Error('YouTrack API Error 502: Bad Gateway');
    expect(isRetryableError(error)).toBe(true);
  });

  it('should return true for 503 service unavailable errors', () => {
    const error = new Error('YouTrack API Error 503: Service Unavailable');
    expect(isRetryableError(error)).toBe(true);
  });

  it('should return true for 504 gateway timeout errors', () => {
    const error = new Error('YouTrack API Error 504: Gateway Timeout');
    expect(isRetryableError(error)).toBe(true);
  });

  it('should return false for 4xx client errors', () => {
    const error = new Error('YouTrack API Error 400: Bad Request');
    expect(isRetryableError(error)).toBe(false);
  });

  it('should return false for 404 not found errors', () => {
    const error = new Error('YouTrack API Error 404: Not Found');
    expect(isRetryableError(error)).toBe(false);
  });

  it('should return false for validation errors', () => {
    const error = new Error('Validation failed: invalid input');
    expect(isRetryableError(error)).toBe(false);
  });

  it('should return false for non-error objects', () => {
    expect(isRetryableError('string error')).toBe(false);
    expect(isRetryableError(null)).toBe(false);
    expect(isRetryableError(undefined)).toBe(false);
  });
});

describe('RetryableOperation', () => {
  let consoleErrorSpy: any;
  let logger: any;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logger = createLogger('TestRetry', LogLevel.ERROR);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('should succeed on first attempt', async () => {
    const operation = vi.fn().mockResolvedValue('success');
    const options: RetryOptions = {
      maxAttempts: 3,
      initialDelay: 100,
      maxDelay: 1000,
      backoffMultiplier: 2,
      jitterFactor: 0.1,
    };

    const retryable = new RetryableOperation(operation, options, logger);
    const result = await retryable.execute();

    expect(result).toBe('success');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('should retry on failure and eventually succeed', async () => {
    const operation = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue('success');
    
    const options: RetryOptions = {
      maxAttempts: 3,
      initialDelay: 10,
      maxDelay: 100,
      backoffMultiplier: 2,
      jitterFactor: 0.1,
    };

    const retryable = new RetryableOperation(operation, options, logger);
    const result = await retryable.execute();

    expect(result).toBe('success');
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('should throw error after max attempts', async () => {
    const error = new Error('ECONNREFUSED');
    const operation = vi.fn().mockRejectedValue(error);
    
    const options: RetryOptions = {
      maxAttempts: 3,
      initialDelay: 10,
      maxDelay: 100,
      backoffMultiplier: 2,
      jitterFactor: 0.1,
    };

    const retryable = new RetryableOperation(operation, options, logger);
    
    await expect(retryable.execute()).rejects.toThrow('ECONNREFUSED');
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('should not retry non-retryable errors', async () => {
    const error = new Error('YouTrack API Error 400: Bad Request');
    const operation = vi.fn().mockRejectedValue(error);
    
    const options: RetryOptions = {
      maxAttempts: 3,
      initialDelay: 10,
      maxDelay: 100,
      backoffMultiplier: 2,
      jitterFactor: 0.1,
      shouldRetry: isRetryableError,
    };

    const retryable = new RetryableOperation(operation, options, logger);
    
    await expect(retryable.execute()).rejects.toThrow('Bad Request');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('should apply exponential backoff', async () => {
    const operation = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue('success');
    
    const options: RetryOptions = {
      maxAttempts: 3,
      initialDelay: 100,
      maxDelay: 10000,
      backoffMultiplier: 2,
      jitterFactor: 0,
    };

    const startTime = Date.now();
    const retryable = new RetryableOperation(operation, options, logger);
    await retryable.execute();
    const duration = Date.now() - startTime;

    // First retry: ~100ms, second retry: ~200ms, total: ~300ms
    expect(duration).toBeGreaterThanOrEqual(250);
    expect(duration).toBeLessThan(500);
  });

  it('should respect max delay', async () => {
    const operation = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue('success');
    
    const options: RetryOptions = {
      maxAttempts: 2,
      initialDelay: 1000,
      maxDelay: 50,
      backoffMultiplier: 10,
      jitterFactor: 0,
    };

    const startTime = Date.now();
    const retryable = new RetryableOperation(operation, options, logger);
    await retryable.execute();
    const duration = Date.now() - startTime;

    // Should use maxDelay (50ms) instead of initialDelay * multiplier (10000ms)
    expect(duration).toBeLessThan(200);
  });

  it('should apply jitter to delays', async () => {
    const operation = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue('success');
    
    const options: RetryOptions = {
      maxAttempts: 2,
      initialDelay: 100,
      maxDelay: 1000,
      backoffMultiplier: 2,
      jitterFactor: 0.5,
    };

    const delays: number[] = [];
    for (let i = 0; i < 5; i++) {
      const startTime = Date.now();
      const retryable = new RetryableOperation(
        vi.fn()
          .mockRejectedValueOnce(new Error('ECONNREFUSED'))
          .mockResolvedValue('success'),
        options,
        logger
      );
      await retryable.execute();
      delays.push(Date.now() - startTime);
    }

    // With jitter, delays should vary
    const uniqueDelays = new Set(delays.map(d => Math.floor(d / 10)));
    expect(uniqueDelays.size).toBeGreaterThan(1);
  });

  it('should use custom shouldRetry function', async () => {
    const operation = vi.fn().mockRejectedValue(new Error('Custom error'));
    
    const shouldRetry = vi.fn().mockReturnValue(false);
    const options: RetryOptions = {
      maxAttempts: 3,
      initialDelay: 10,
      maxDelay: 100,
      backoffMultiplier: 2,
      jitterFactor: 0.1,
      shouldRetry,
    };

    const retryable = new RetryableOperation(operation, options, logger);
    
    await expect(retryable.execute()).rejects.toThrow('Custom error');
    expect(operation).toHaveBeenCalledTimes(1);
    expect(shouldRetry).toHaveBeenCalledTimes(1);
  });
});

describe('withRetry', () => {
  let consoleErrorSpy: any;
  let logger: any;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logger = createLogger('TestRetry', LogLevel.ERROR);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('should use default retry options', async () => {
    const operation = vi.fn().mockResolvedValue('success');

    const result = await withRetry(operation, {}, logger);

    expect(result).toBe('success');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('should merge partial options with defaults', async () => {
    const operation = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue('success');

    const result = await withRetry(
      operation,
      { maxAttempts: 5, initialDelay: 10 },
      logger
    );

    expect(result).toBe('success');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('should use default isRetryableError function', async () => {
    const operation = vi.fn().mockRejectedValue(new Error('YouTrack API Error 400'));

    await expect(withRetry(operation, {}, logger)).rejects.toThrow();
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('should allow custom shouldRetry function', async () => {
    const operation = vi.fn().mockRejectedValue(new Error('Custom error'));
    const shouldRetry = () => true;

    await expect(
      withRetry(operation, { shouldRetry, maxAttempts: 2, initialDelay: 10 }, logger)
    ).rejects.toThrow();
    
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('should use RETRY constants as defaults', async () => {
    const operation = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue('success');

    const result = await withRetry(operation, {}, logger);

    expect(result).toBe('success');
    // Should retry up to RETRY.MAX_ATTEMPTS (3) times
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('should handle successful operation without retries', async () => {
    const operation = vi.fn().mockResolvedValue({ data: 'test' });

    const result = await withRetry(operation, {}, logger);

    expect(result).toEqual({ data: 'test' });
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('should propagate error after all retries exhausted', async () => {
    const error = new Error('ECONNREFUSED: Connection refused');
    const operation = vi.fn().mockRejectedValue(error);

    await expect(
      withRetry(operation, { maxAttempts: 2, initialDelay: 10 }, logger)
    ).rejects.toThrow('ECONNREFUSED');
    
    expect(operation).toHaveBeenCalledTimes(2);
  });
});
