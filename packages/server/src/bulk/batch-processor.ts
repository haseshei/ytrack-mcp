/**
 * Batch Processor (Strategy Pattern)
 * 
 * Divides large update operations into smaller batches for better resource management.
 * Supports multiple batching strategies and provides configurable delays between batches.
 */

import { BULK_UPDATE_BATCHING } from '../config/bulk-update-constants.js';
import { createLogger, LogLevel } from '../logging/logger.js';

const logger = createLogger('BatchProcessor', LogLevel.DEBUG);

/**
 * Configuration for batch processing
 */
export interface BatchConfig {
  /** Number of items per batch */
  batchSize: number;
  /** Delay between batches in milliseconds */
  interBatchDelayMs: number;
}

/**
 * Strategy interface for calculating batch parameters
 */
export interface IBatchStrategy {
  /**
   * Determine batch size for given input
   * @param totalItems Total number of items to process
   * @returns Batch size to use
   */
  calculateBatchSize(totalItems: number): number;

  /**
   * Calculate delay between batches
   * @param batchNumber Current batch number (0-indexed)
   * @param totalBatches Total number of batches
   * @returns Delay in milliseconds
   */
  calculateDelay(batchNumber: number, totalBatches: number): number;
}

/**
 * Fixed batch strategy - uses constant batch size and delay
 */
export class FixedBatchStrategy implements IBatchStrategy {
  constructor(
    private readonly batchSize: number,
    private readonly delayMs: number
  ) {}

  calculateBatchSize(_totalItems: number): number {
    return this.batchSize;
  }

  calculateDelay(batchNumber: number, totalBatches: number): number {
    // No delay after the last batch
    return batchNumber < totalBatches - 1 ? this.delayMs : 0;
  }
}

/**
 * Batch processor interface
 */
export interface IBatchProcessor {
  /**
   * Process updates in batches
   * @param updates Array of updates to process
   * @param processFn Function to process each batch
   * @returns Aggregated results from all batches
   */
  processBatches<T, R>(
    updates: T[],
    processFn: (batch: T[]) => Promise<R[]>
  ): Promise<R[]>;

  /**
   * Get current configuration
   */
  getConfig(): BatchConfig;
}

/**
 * Batch processor implementation
 * Divides large operations into batches and processes them sequentially
 */
export class BatchProcessor implements IBatchProcessor {
  private readonly config: BatchConfig;
  private readonly strategy: IBatchStrategy;

  constructor(
    config?: Partial<BatchConfig>,
    strategy?: IBatchStrategy
  ) {
    // Use provided config or defaults from constants
    this.config = {
      batchSize: config?.batchSize ?? BULK_UPDATE_BATCHING.BATCH_SIZE,
      interBatchDelayMs: config?.interBatchDelayMs ?? BULK_UPDATE_BATCHING.INTER_BATCH_DELAY_MS,
    };

    // Use provided strategy or create default fixed strategy
    this.strategy = strategy ?? new FixedBatchStrategy(
      this.config.batchSize,
      this.config.interBatchDelayMs
    );

    logger.debug('BatchProcessor initialized', {
      batchSize: this.config.batchSize,
      interBatchDelayMs: this.config.interBatchDelayMs,
    });
  }

  /**
   * Process updates in batches with sequential execution
   */
  async processBatches<T, R>(
    updates: T[],
    processFn: (batch: T[]) => Promise<R[]>
  ): Promise<R[]> {
    if (updates.length === 0) {
      return [];
    }

    const batchSize = this.strategy.calculateBatchSize(updates.length);
    const batches = this.divideBatches(updates, batchSize);
    const totalBatches = batches.length;

    logger.info('Starting batch processing', {
      totalItems: updates.length,
      batchSize,
      totalBatches,
    });

    const allResults: R[] = [];
    const startTime = Date.now();

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i]!;
      const batchStartTime = Date.now();

      try {
        logger.debug(`Processing batch ${i + 1}/${totalBatches}`, {
          batchNumber: i + 1,
          batchSize: batch.length,
        });

        // Process the batch
        const batchResults = await processFn(batch);
        allResults.push(...batchResults);

        const batchDuration = Date.now() - batchStartTime;
        logger.debug(`Batch ${i + 1}/${totalBatches} completed`, {
          batchNumber: i + 1,
          itemsProcessed: batch.length,
          duration: batchDuration,
        });

        // Apply delay before next batch (if not the last batch)
        const delay = this.strategy.calculateDelay(i, totalBatches);
        if (delay > 0) {
          logger.debug(`Waiting ${delay}ms before next batch`);
          await this.sleep(delay);
        }
      } catch (error) {
        const batchDuration = Date.now() - batchStartTime;
        logger.error(`Error processing batch ${i + 1}/${totalBatches}`, {
          batchNumber: i + 1,
          error: error instanceof Error ? error.message : String(error),
          duration: batchDuration,
        });
        
        // Batch failure handling with continuation:
        // Instead of throwing and stopping all processing, we continue with the next batch
        // This allows partial success even if some batches fail completely
        logger.warn(`Continuing with next batch despite batch ${i + 1} failure`, {
          remainingBatches: totalBatches - i - 1,
        });
        
        // Add error results for all items in the failed batch
        const errorResults = batch.map(_item => ({
          // We need a way to identify the item - this is a limitation
          // The processFn should handle individual item errors
          error: `Batch processing failed: ${error instanceof Error ? error.message : String(error)}`,
        })) as R[];
        
        allResults.push(...errorResults);
        
        // Continue to next batch
        continue;
      }
    }

    const totalDuration = Date.now() - startTime;
    logger.info('Batch processing completed', {
      totalItems: updates.length,
      totalBatches,
      resultsCount: allResults.length,
      duration: totalDuration,
    });

    return allResults;
  }

  /**
   * Get current configuration
   */
  getConfig(): BatchConfig {
    return { ...this.config };
  }

  /**
   * Divide updates into batches
   */
  private divideBatches<T>(updates: T[], batchSize: number): T[][] {
    const batches: T[][] = [];
    for (let i = 0; i < updates.length; i += batchSize) {
      batches.push(updates.slice(i, i + batchSize));
    }
    return batches;
  }

  /**
   * Sleep for specified milliseconds
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
