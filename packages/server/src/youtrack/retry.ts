/**
 * Retry logic module for handling transient failures with exponential backoff.
 * 
 * This module provides utilities for retrying operations that may fail due to
 * transient network issues or temporary service unavailability. It implements
 * exponential backoff with jitter to prevent thundering herd problems.
 */

import { RETRY } from '../config/constants.js';
import { Logger } from '../logging/logger.js';
import { MCPError } from '../error-handling.js';

/**
 * Configuration options for retry behavior.
 */
export interface RetryOptions {
  /** Maximum number of retry attempts (including the initial attempt) */
  maxAttempts: number;
  /** Initial delay before the first retry in milliseconds */
  initialDelay: number;
  /** Maximum delay between retries in milliseconds */
  maxDelay: number;
  /** Multiplier for exponential backoff (e.g., 2 means delay doubles each time) */
  backoffMultiplier: number;
  /** Jitter factor to randomize delays (0.0 to 1.0) to prevent thundering herd */
  jitterFactor: number;
  /** Optional function to determine if an error should trigger a retry */
  shouldRetry?: (error: any) => boolean;
}

/**
 * A retryable operation that executes with exponential backoff and jitter.
 * 
 * This class encapsulates the retry logic for a single operation, handling
 * exponential backoff calculation, jitter application, and retry decision making.
 * 
 * @template T - The return type of the operation
 * 
 * @example
 * ```typescript
 * const operation = new RetryableOperation(
 *   () => fetchDataFromAPI(),
 *   { maxAttempts: 3, initialDelay: 1000, maxDelay: 10000, backoffMultiplier: 2, jitterFactor: 0.1 },
 *   logger
 * );
 * const result = await operation.execute();
 * ```
 */
export class RetryableOperation<T> {
  /**
   * Creates a new retryable operation.
   * 
   * @param operation - The async operation to retry
   * @param options - Retry configuration options
   * @param logger - Logger for recording retry attempts
   */
  constructor(
    private operation: () => Promise<T>,
    private options: RetryOptions,
    private logger: Logger
  ) {}

  /**
   * Executes the operation with retry logic.
   * 
   * Attempts the operation up to maxAttempts times, applying exponential backoff
   * with jitter between attempts. If all attempts fail, throws the last error.
   * 
   * @returns The result of the successful operation
   * @throws The last error if all retry attempts are exhausted
   */
  async execute(): Promise<T> {
    let lastError: any;
    let delay = this.options.initialDelay;

    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt++) {
      try {
        return await this.operation();
      } catch (error) {
        lastError = error;

        // Check if we should retry this error
        if (this.options.shouldRetry && !this.options.shouldRetry(error)) {
          this.logger.debug('Error is not retryable, failing immediately', {
            error: error instanceof Error ? error.message : String(error),
            attempt
          });
          throw error;
        }

        // Don't retry on last attempt
        if (attempt === this.options.maxAttempts) {
          this.logger.error('All retry attempts exhausted', {
            error: error instanceof Error ? error.message : String(error),
            totalAttempts: this.options.maxAttempts
          });
          break;
        }

        // Cap delay at maxDelay before applying jitter
        const cappedDelay = Math.min(delay, this.options.maxDelay);
        
        // Calculate delay with jitter for this attempt
        const delayWithJitter = this.addJitter(cappedDelay);

        // Log retry attempt
        this.logger.warn(`Operation failed, retrying (attempt ${attempt}/${this.options.maxAttempts})`, {
          error: error instanceof Error ? error.message : String(error),
          nextRetryIn: delayWithJitter,
          attempt,
          maxAttempts: this.options.maxAttempts
        });

        // Wait before next retry
        await this.sleep(delayWithJitter);

        // Increase delay for next attempt using exponential backoff, capped at maxDelay
        delay = Math.min(delay * this.options.backoffMultiplier, this.options.maxDelay);
      }
    }

    // All retries exhausted, throw the last error
    throw lastError;
  }

  /**
   * Sleeps for the specified duration.
   * 
   * @param ms - Duration to sleep in milliseconds
   * @returns A promise that resolves after the specified duration
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Adds random jitter to a delay value.
   * 
   * Jitter helps prevent thundering herd problems by randomizing retry timing.
   * The jitter is calculated as a random value between -jitterFactor and +jitterFactor
   * of the original delay.
   * 
   * @param delay - The base delay in milliseconds
   * @returns The delay with jitter applied, guaranteed to be non-negative
   */
  private addJitter(delay: number): number {
    // Jitter calculation breakdown:
    // 1. Math.random() generates a value between 0 and 1
    // 2. Math.random() * 2 scales it to 0 to 2
    // 3. (Math.random() * 2 - 1) shifts it to -1 to +1 (symmetric around 0)
    // 4. Multiply by jitterFactor (e.g., 0.1) to get -10% to +10% of delay
    // 5. Multiply by delay to get the actual jitter amount in milliseconds
    //
    // Example with delay=1000ms and jitterFactor=0.1:
    // - Random value -1 to +1 → jitter range -100ms to +100ms
    // - Final delay range: 900ms to 1100ms
    //
    // This randomization prevents multiple clients from retrying simultaneously
    // after a shared failure (thundering herd problem)
    const jitter = delay * this.options.jitterFactor * (Math.random() * 2 - 1);
    
    // Ensure the result is never negative (could happen if jitter is larger than delay)
    return Math.max(0, delay + jitter);
  }
}

/**
 * Helper function for retrying operations with sensible defaults.
 * 
 * This is the recommended way to add retry logic to operations. It provides
 * default values from the RETRY configuration and allows partial overrides.
 * 
 * @template T - The return type of the operation
 * @param operation - The async operation to retry
 * @param options - Partial retry options (merged with defaults)
 * @param logger - Logger for recording retry attempts
 * @returns The result of the successful operation
 * @throws The last error if all retry attempts are exhausted
 * 
 * @example
 * ```typescript
 * // Use default retry configuration
 * const result = await withRetry(
 *   () => youtrackClient.getIssue('ISSUE-123'),
 *   {},
 *   logger
 * );
 * 
 * // Override specific options
 * const result = await withRetry(
 *   () => youtrackClient.createIssue(data),
 *   { maxAttempts: 5, initialDelay: 2000 },
 *   logger
 * );
 * 
 * // Custom retry logic
 * const result = await withRetry(
 *   () => riskyOperation(),
 *   { shouldRetry: (error) => error.code === 'TEMPORARY_FAILURE' },
 *   logger
 * );
 * ```
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  options: Partial<RetryOptions> = {},
  logger: Logger
): Promise<T> {
  const fullOptions: RetryOptions = {
    maxAttempts: options.maxAttempts ?? RETRY.MAX_ATTEMPTS,
    initialDelay: options.initialDelay ?? RETRY.INITIAL_DELAY,
    maxDelay: options.maxDelay ?? RETRY.MAX_DELAY,
    backoffMultiplier: options.backoffMultiplier ?? RETRY.BACKOFF_MULTIPLIER,
    jitterFactor: options.jitterFactor ?? RETRY.JITTER_FACTOR,
    shouldRetry: options.shouldRetry ?? isRetryableError,
  };

  const retryable = new RetryableOperation(operation, fullOptions, logger);
  return retryable.execute();
}

/**
 * Determines if an error should trigger a retry attempt.
 * 
 * This function implements the default retry logic, identifying transient errors
 * that are likely to succeed on retry (network errors, rate limits, server errors)
 * versus permanent errors that will not benefit from retrying (client errors).
 * 
 * @param error - The error to evaluate
 * @returns true if the error is retryable, false otherwise
 * 
 * @example
 * ```typescript
 * // Network errors are retryable
 * isRetryableError(new Error('ECONNREFUSED')); // true
 * 
 * // Rate limits are retryable
 * isRetryableError(new Error('YouTrack API Error 429')); // true
 * 
 * // Client errors are not retryable
 * isRetryableError(new Error('YouTrack API Error 400')); // false
 * ```
 */
export function isRetryableError(error: any): boolean {
  // Check HTTP status codes on MCPError before falling through to message checks
  if (error instanceof MCPError) {
    const sc = error.details?.statusCode as number | undefined;
    if (sc !== undefined) {
      return sc === 429 || sc === 502 || sc === 503 || sc === 504 || (sc >= 500 && sc < 600);
    }
    // MCPError with no statusCode is not retryable (e.g. auth errors, 404s)
    return false;
  }

  const message = error?.message || String(error);

  // Retry on network errors (connection issues)
  if (message.includes('ECONNREFUSED') ||
      message.includes('ENOTFOUND') ||
      message.includes('ETIMEDOUT') ||
      message.includes('ESOCKETTIMEDOUT') ||
      message.includes('ECONNRESET') ||
      message.includes('EHOSTUNREACH') ||
      message.includes('ENETUNREACH') ||
      message.includes('EAI_AGAIN') ||
      message.includes('ERR_HTTP2_STREAM_CANCEL')) {
    return true;
  }

  // Retry on 5xx server errors (temporary server issues)
  if (message.includes('YouTrack API Error 5')) {
    return true;
  }

  // Retry on 429 (rate limit exceeded)
  if (message.includes('YouTrack API Error 429')) {
    return true;
  }

  // Retry on 502 (bad gateway)
  if (message.includes('YouTrack API Error 502')) {
    return true;
  }

  // Retry on 503 (service unavailable)
  if (message.includes('YouTrack API Error 503')) {
    return true;
  }

  // Retry on 504 (gateway timeout)
  if (message.includes('YouTrack API Error 504')) {
    return true;
  }

  // Don't retry on 4xx client errors (except 429)
  // These indicate problems with the request that won't be fixed by retrying
  return false;
}
