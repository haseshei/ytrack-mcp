/**
 * Concurrency Limiter (Semaphore Pattern)
 * 
 * Controls the maximum number of simultaneous operations to prevent
 * server overload and resource exhaustion. Uses a semaphore-based
 * approach with a queue for pending requests.
 * 
 * Requirements: 1.1, 1.2, 1.3, 1.4, 10.2
 */

import { BULK_UPDATE_CONFIG } from '../config/bulk-update-constants.js';
import { createLogger, LogLevel } from '../logging/logger.js';

const logger = createLogger('ConcurrencyLimiter', LogLevel.DEBUG);

/**
 * Configuration for concurrency control
 */
export interface ConcurrencyConfig {
  /** Maximum number of concurrent operations */
  maxConcurrent: number;
}

/**
 * Interface for concurrency limiter
 */
export interface IConcurrencyLimiter {
  /**
   * Execute a function with concurrency control
   * @param fn Function to execute
   * @returns Promise that resolves when function completes
   */
  execute<T>(fn: () => Promise<T>): Promise<T>;
  
  /**
   * Get current queue depth (number of pending requests)
   */
  getQueueDepth(): number;
  
  /**
   * Get number of active requests currently executing
   */
  getActiveCount(): number;
  
  /**
   * Get configuration
   */
  getConfig(): ConcurrencyConfig;
}

/**
 * Queued request waiting for execution
 */
interface QueuedRequest<T> {
  fn: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (error: any) => void;
}

/**
 * Concurrency Limiter implementation using Semaphore pattern
 * 
 * This class controls access to a limited resource (API request slots)
 * by maintaining a counter of available permits and a queue for pending
 * requests. When a slot becomes available, the next queued request is
 * automatically processed.
 */
export class ConcurrencyLimiter implements IConcurrencyLimiter {
  private readonly config: ConcurrencyConfig;
  private activeCount: number = 0;
  private readonly queue: QueuedRequest<any>[] = [];
  
  /**
   * Create a new concurrency limiter
   * @param config Configuration for concurrency control
   */
  constructor(config?: Partial<ConcurrencyConfig>) {
    this.config = {
      maxConcurrent: config?.maxConcurrent ?? BULK_UPDATE_CONFIG.CONCURRENCY.MAX_CONCURRENT,
    };
    
    logger.debug('ConcurrencyLimiter initialized', {
      maxConcurrent: this.config.maxConcurrent,
    });
  }
  
  /**
   * Execute a function with concurrency control
   * 
   * If a slot is available, the function executes immediately.
   * Otherwise, it's queued until a slot becomes available.
   * 
   * @param fn Function to execute
   * @returns Promise that resolves when function completes
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    // Log concurrency metrics
    logger.debug('Concurrency limiter execute called', {
      activeCount: this.activeCount,
      queueDepth: this.queue.length,
      maxConcurrent: this.config.maxConcurrent,
      willQueue: this.activeCount >= this.config.maxConcurrent,
    });

    // If we're under the limit, execute immediately
    if (this.activeCount < this.config.maxConcurrent) {
      return this.executeImmediate(fn);
    }
    
    // Otherwise, queue the request
    return this.enqueue(fn);
  }
  
  /**
   * Execute a function immediately (without queueing)
   */
  private async executeImmediate<T>(fn: () => Promise<T>): Promise<T> {
    this.activeCount++;
    
    logger.debug('Executing request immediately', {
      activeCount: this.activeCount,
      queueDepth: this.queue.length,
    });
    
    try {
      const result = await fn();
      return result;
    } finally {
      this.activeCount--;
      logger.debug('Request completed', {
        activeCount: this.activeCount,
        queueDepth: this.queue.length,
      });
      this.processQueue();
    }
  }
  
  /**
   * Enqueue a function for later execution
   */
  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ fn, resolve, reject });
      
      logger.debug('Request queued', {
        queueDepth: this.queue.length,
        activeCount: this.activeCount,
      });
    });
  }
  
  /**
   * Process the next item in the queue if a slot is available
   */
  private processQueue(): void {
    // If we're at capacity or queue is empty, nothing to do
    if (this.activeCount >= this.config.maxConcurrent || this.queue.length === 0) {
      return;
    }
    
    // Get the next request from the queue (FIFO)
    const request = this.queue.shift();
    if (!request) {
      return;
    }
    
    logger.debug('Processing queued request', {
      queueDepth: this.queue.length,
      activeCount: this.activeCount,
    });
    
    // Execute the request
    this.activeCount++;
    
    request.fn()
      .then(result => {
        request.resolve(result);
      })
      .catch(error => {
        request.reject(error);
      })
      .finally(() => {
        this.activeCount--;
        this.processQueue();
      });
  }
  
  /**
   * Get current queue depth (number of pending requests)
   */
  getQueueDepth(): number {
    return this.queue.length;
  }
  
  /**
   * Get number of active requests currently executing
   */
  getActiveCount(): number {
    return this.activeCount;
  }
  
  /**
   * Get configuration
   */
  getConfig(): ConcurrencyConfig {
    return { ...this.config };
  }
}

/**
 * Create a default concurrency limiter instance
 */
export function createConcurrencyLimiter(config?: Partial<ConcurrencyConfig>): IConcurrencyLimiter {
  return new ConcurrencyLimiter(config);
}
