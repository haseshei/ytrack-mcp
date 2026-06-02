/**
 * Bulk Update Orchestrator
 * 
 * Coordinates all performance optimization components to execute bulk updates
 * efficiently. Integrates Concurrency Limiter, Batch Processor, and Response
 * Optimizer to provide controlled, efficient bulk update operations.
 * 
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 9.1, 9.2, 9.3, 10.1
 */

import { createLogger, LogLevel } from '../logging/logger.js';
import { IConcurrencyLimiter, ConcurrencyLimiter } from './concurrency-limiter.js';
import { IBatchProcessor, BatchProcessor } from './batch-processor.js';
import { IResponseOptimizer, ResponseOptimizer, RawUpdateResult, BulkUpdateResult, ResponseFormat } from './response-optimizer.js';
import { BULK_UPDATE_CONFIG } from '../config/bulk-update-constants.js';
import { withRetry, isRetryableError } from '../youtrack/retry.js';

const logger = createLogger('BulkUpdateOrchestrator', LogLevel.DEBUG);

/**
 * Options for bulk update execution
 */
export interface BulkUpdateOptions {
  /** Response format: 'compact' or 'detailed' (default: 'detailed') */
  responseFormat?: ResponseFormat;
  /** Override default batch size */
  batchSize?: number;
  /** Override default concurrency limit */
  concurrency?: number;
  /** Enable/disable caching (default: true) */
  enableCaching?: boolean;
}

/**
 * Input for uniform mode bulk update
 */
export interface UniformBulkUpdateInput {
  /** Array of issue IDs to update */
  issueIds: string[];
  /** Fields to apply to all issues */
  fields: Record<string, any>;
}

/**
 * Input for per-issue mode bulk update
 */
export interface PerIssueBulkUpdateInput {
  /** Array of per-issue updates */
  updates: Array<{
    issueId: string;
    fields: Record<string, any>;
  }>;
}

/**
 * Combined bulk update input type
 */
export type BulkUpdateInput = UniformBulkUpdateInput | PerIssueBulkUpdateInput;

/**
 * Function type for executing a single issue update
 */
export type UpdateFunction = (issueId: string, fields: Record<string, any>) => Promise<any>;

/**
 * Bulk update orchestrator interface
 */
export interface IBulkUpdateOrchestrator {
  /**
   * Execute bulk update with all optimizations
   * @param input Bulk update input
   * @param updateFn Function to update a single issue
   * @param options Update options
   * @returns Update results
   */
  execute(
    input: BulkUpdateInput,
    updateFn: UpdateFunction,
    options?: BulkUpdateOptions
  ): Promise<BulkUpdateResult>;
}

/**
 * Individual update task for processing
 */
interface UpdateTask {
  issueId: string;
  fields: Record<string, any>;
}

/**
 * Bulk Update Orchestrator implementation
 * 
 * Coordinates all performance components using dependency injection
 * for testability and flexibility.
 */
export class BulkUpdateOrchestrator implements IBulkUpdateOrchestrator {
  private readonly concurrencyLimiter: IConcurrencyLimiter;
  private readonly batchProcessor: IBatchProcessor;
  private readonly responseOptimizer: IResponseOptimizer;

  /**
   * Create a new bulk update orchestrator
   * 
   * @param concurrencyLimiter Concurrency limiter instance (optional, uses default if not provided)
   * @param batchProcessor Batch processor instance (optional, uses default if not provided)
   * @param responseOptimizer Response optimizer instance (optional, uses default if not provided)
   */
  constructor(
    concurrencyLimiter?: IConcurrencyLimiter,
    batchProcessor?: IBatchProcessor,
    responseOptimizer?: IResponseOptimizer
  ) {
    this.concurrencyLimiter = concurrencyLimiter ?? new ConcurrencyLimiter();
    this.batchProcessor = batchProcessor ?? new BatchProcessor();
    this.responseOptimizer = responseOptimizer ?? new ResponseOptimizer();

    logger.debug('BulkUpdateOrchestrator initialized', {
      concurrencyConfig: this.concurrencyLimiter.getConfig(),
      batchConfig: this.batchProcessor.getConfig(),
    });
  }

  /**
   * Execute bulk update with all optimizations
   */
  async execute(
    input: BulkUpdateInput,
    updateFn: UpdateFunction,
    options?: BulkUpdateOptions
  ): Promise<BulkUpdateResult> {
    const startTime = Date.now();

    // Validate input
    this.validateInput(input);

    // Apply configuration overrides if provided
    const effectiveOptions = this.applyOptions(options);

    // Normalize input to update tasks
    const tasks = this.normalizeInput(input);

    logger.info('Starting bulk update execution', {
      totalIssues: tasks.length,
      responseFormat: effectiveOptions.responseFormat,
      batchSize: effectiveOptions.batchSize,
      concurrency: effectiveOptions.concurrency,
      enableCaching: effectiveOptions.enableCaching,
    });

    try {
      // Process updates in batches with concurrency control
      const rawResults = await this.processBatches(tasks, updateFn, effectiveOptions);

      // Optimize response based on format preference
      const result = this.responseOptimizer.optimize(
        rawResults,
        effectiveOptions.responseFormat
      );

      // Add timing and batch metrics
      const duration = Date.now() - startTime;
      result.summary.duration = duration;
      result.summary.batchCount = Math.ceil(tasks.length / (effectiveOptions.batchSize || BULK_UPDATE_CONFIG.BATCHING.BATCH_SIZE));

      // Calculate throughput
      const throughput = duration > 0 ? (tasks.length / duration) * 1000 : 0;

      logger.info('Bulk update execution completed', {
        total: result.summary.total,
        succeeded: result.summary.succeeded,
        failed: result.summary.failed,
        duration,
        durationSeconds: (duration / 1000).toFixed(2),
        batchCount: result.summary.batchCount,
        throughput: throughput.toFixed(2),
        throughputUnit: 'issues/second',
      });

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      logger.error('Bulk update execution failed', {
        error: error instanceof Error ? error.message : String(error),
        duration,
        totalIssues: tasks.length,
      });
      throw error;
    }
  }

  /**
   * Validate bulk update input
   */
  private validateInput(input: BulkUpdateInput): void {
    if (!input) {
      throw new Error('Bulk update input is required');
    }

    // Check for uniform mode
    if ('issueIds' in input) {
      if (!Array.isArray(input.issueIds) || input.issueIds.length === 0) {
        throw new Error('issueIds must be a non-empty array');
      }
      if (!input.fields || typeof input.fields !== 'object') {
        throw new Error('fields must be an object');
      }
    }
    // Check for per-issue mode
    else if ('updates' in input) {
      if (!Array.isArray(input.updates) || input.updates.length === 0) {
        throw new Error('updates must be a non-empty array');
      }
      for (const update of input.updates) {
        if (!update.issueId || typeof update.issueId !== 'string') {
          throw new Error('Each update must have a valid issueId');
        }
        if (!update.fields || typeof update.fields !== 'object') {
          throw new Error('Each update must have a fields object');
        }
      }
    } else {
      throw new Error('Invalid bulk update input: must provide either issueIds+fields or updates array');
    }
  }

  /**
   * Apply options with defaults
   */
  private applyOptions(options?: BulkUpdateOptions): Required<BulkUpdateOptions> {
    return {
      responseFormat: options?.responseFormat ?? BULK_UPDATE_CONFIG.RESPONSE.DEFAULT_FORMAT,
      batchSize: options?.batchSize ?? BULK_UPDATE_CONFIG.BATCHING.BATCH_SIZE,
      concurrency: options?.concurrency ?? BULK_UPDATE_CONFIG.CONCURRENCY.MAX_CONCURRENT,
      enableCaching: options?.enableCaching ?? BULK_UPDATE_CONFIG.CACHING.ENABLED,
    };
  }

  /**
   * Normalize input to update tasks
   */
  private normalizeInput(input: BulkUpdateInput): UpdateTask[] {
    if ('issueIds' in input) {
      // Uniform mode: same fields for all issues
      return input.issueIds.map(issueId => ({
        issueId,
        fields: input.fields,
      }));
    } else {
      // Per-issue mode: different fields per issue
      return input.updates.map(update => ({
        issueId: update.issueId,
        fields: update.fields,
      }));
    }
  }

  /**
   * Process updates in batches with concurrency control
   */
  private async processBatches(
    tasks: UpdateTask[],
    updateFn: UpdateFunction,
    options: Required<BulkUpdateOptions>
  ): Promise<RawUpdateResult[]> {
    // Create batch processor with overridden config if needed
    const batchProcessor = options.batchSize !== BULK_UPDATE_CONFIG.BATCHING.BATCH_SIZE
      ? new BatchProcessor({ batchSize: options.batchSize })
      : this.batchProcessor;

    // Create concurrency limiter with overridden config if needed
    const concurrencyLimiter = options.concurrency !== BULK_UPDATE_CONFIG.CONCURRENCY.MAX_CONCURRENT
      ? new ConcurrencyLimiter({ maxConcurrent: options.concurrency })
      : this.concurrencyLimiter;

    // Process batches
    return await batchProcessor.processBatches(
      tasks,
      async (batch: UpdateTask[]) => {
        // Process each task in the batch with concurrency control
        const batchResults = await Promise.all(
          batch.map(task =>
            concurrencyLimiter.execute(async () => {
              return await this.executeUpdate(task, updateFn);
            })
          )
        );
        return batchResults;
      }
    );
  }

  /**
   * Execute a single update with error handling and retry logic for transient failures
   */
  private async executeUpdate(
    task: UpdateTask,
    updateFn: UpdateFunction
  ): Promise<RawUpdateResult> {
    try {
      // Wrap the update function with retry logic for transient failures
      // Note: updateFn is typically a mutation (POST/PUT), so we only retry if it's safe
      // The YouTrack client already handles retry logic for idempotent operations
      const issue = await withRetry(
        () => updateFn(task.issueId, task.fields),
        {
          maxAttempts: 2, // Limited retries for mutations to avoid duplicates
          initialDelay: 500,
          shouldRetry: (error) => {
            // Only retry truly transient errors for mutations
            return isRetryableError(error) && this.isTransientError(error);
          },
        },
        logger
      );
      
      return {
        issueId: task.issueId,
        issue,
      };
    } catch (error) {
      // Capture error but continue processing other issues (partial failure handling)
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      // Determine if error is transient and could be retried
      const isTransient = this.isTransientError(error);
      
      logger.debug('Update failed for issue after retries', {
        issueId: task.issueId,
        error: errorMessage,
        isTransient,
      });
      
      return {
        issueId: task.issueId,
        error: errorMessage,
      };
    }
  }

  /**
   * Check if an error is transient and could potentially be retried
   */
  private isTransientError(error: any): boolean {
    const message = error?.message || String(error);
    
    // Network errors
    if (message.includes('ECONNREFUSED') ||
        message.includes('ENOTFOUND') ||
        message.includes('ETIMEDOUT') ||
        message.includes('ECONNRESET') ||
        message.includes('socket')) {
      return true;
    }
    
    // Server errors (5xx)
    if (message.includes('500') || 
        message.includes('502') || 
        message.includes('503') || 
        message.includes('504')) {
      return true;
    }
    
    // Rate limiting
    if (message.includes('429') || message.includes('rate limit')) {
      return true;
    }
    
    return false;
  }
}

/**
 * Create a default bulk update orchestrator instance
 */
export function createBulkUpdateOrchestrator(
  concurrencyLimiter?: IConcurrencyLimiter,
  batchProcessor?: IBatchProcessor,
  responseOptimizer?: IResponseOptimizer
): IBulkUpdateOrchestrator {
  return new BulkUpdateOrchestrator(concurrencyLimiter, batchProcessor, responseOptimizer);
}
