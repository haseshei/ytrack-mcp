/**
 * Response Optimizer
 * 
 * Formats bulk update responses based on client requirements (compact vs detailed).
 * Compact format reduces response size by 50-80% by excluding full issue objects.
 */

import { createLogger, LogLevel } from '../logging/logger.js';

const logger = createLogger('ResponseOptimizer', LogLevel.DEBUG);

/**
 * Raw update result from API operations
 */
export interface RawUpdateResult {
  /** Issue ID that was updated */
  issueId: string;
  /** Full issue object (if available) */
  issue?: any;
  /** Error message (if update failed) */
  error?: string;
}

/**
 * Optimized bulk update result
 */
export interface BulkUpdateResult {
  /** Successfully updated issues */
  successful: Array<{
    issueId: string;
    issue?: any;  // Only included in detailed mode
  }>;
  /** Failed updates */
  failed: Array<{
    issueId: string;
    error: string;
  }>;
  /** Summary statistics */
  summary: {
    total: number;
    succeeded: number;
    failed: number;
    duration?: number;
    batchCount?: number;
  };
}

/**
 * Response format options
 */
export type ResponseFormat = 'compact' | 'detailed';

/**
 * Response optimizer interface
 */
export interface IResponseOptimizer {
  /**
   * Optimize response based on format preference
   * @param results Raw update results
   * @param format Desired response format
   * @returns Optimized response
   */
  optimize(
    results: RawUpdateResult[],
    format: ResponseFormat
  ): BulkUpdateResult;
}

/**
 * Response optimizer implementation
 * Formats responses based on client requirements
 */
export class ResponseOptimizer implements IResponseOptimizer {
  /**
   * Optimize response based on format preference
   */
  optimize(
    results: RawUpdateResult[],
    format: ResponseFormat = 'detailed'
  ): BulkUpdateResult {
    logger.debug('Optimizing response', {
      resultCount: results.length,
      format,
    });

    const successful: Array<{ issueId: string; issue?: any }> = [];
    const failed: Array<{ issueId: string; error: string }> = [];

    // Separate successful and failed results
    for (const result of results) {
      if (result.error) {
        failed.push({
          issueId: result.issueId,
          error: result.error,
        });
      } else {
        // In compact mode, exclude the full issue object
        if (format === 'compact') {
          successful.push({
            issueId: result.issueId,
          });
        } else {
          // In detailed mode, include the full issue object (backward compatible)
          successful.push({
            issueId: result.issueId,
            issue: result.issue,
          });
        }
      }
    }

    const optimizedResult: BulkUpdateResult = {
      successful,
      failed,
      summary: {
        total: results.length,
        succeeded: successful.length,
        failed: failed.length,
      },
    };

    logger.debug('Response optimization completed', {
      format,
      total: results.length,
      succeeded: successful.length,
      failed: failed.length,
    });

    return optimizedResult;
  }
}
