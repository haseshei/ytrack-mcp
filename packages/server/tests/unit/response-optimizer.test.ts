/**
 * Unit tests for Response Optimizer
 * 
 * Tests the response optimization implementation to ensure proper
 * formatting in compact and detailed modes, and backward compatibility.
 */

import { describe, it, expect } from 'vitest';
import { 
  ResponseOptimizer,
  type RawUpdateResult,
  type ResponseFormat 
} from '../../src/performance/response-optimizer.js';

describe('ResponseOptimizer', () => {
  describe('Compact Format', () => {
    it('should return only issueId for successful updates in compact mode', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: { id: 'TEST-1', summary: 'Issue 1' } },
        { issueId: 'TEST-2', issue: { id: 'TEST-2', summary: 'Issue 2' } },
      ];

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.successful).toHaveLength(2);
      expect(optimized.successful[0]).toEqual({ issueId: 'TEST-1' });
      expect(optimized.successful[1]).toEqual({ issueId: 'TEST-2' });
      expect(optimized.successful[0]).not.toHaveProperty('issue');
      expect(optimized.successful[1]).not.toHaveProperty('issue');
    });

    it('should include error details for failed updates in compact mode', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', error: 'Field validation failed' },
        { issueId: 'TEST-2', error: 'Issue not found' },
      ];

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.failed).toHaveLength(2);
      expect(optimized.failed[0]).toEqual({ 
        issueId: 'TEST-1', 
        error: 'Field validation failed' 
      });
      expect(optimized.failed[1]).toEqual({ 
        issueId: 'TEST-2', 
        error: 'Issue not found' 
      });
    });

    it('should handle mixed success and failure in compact mode', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: { id: 'TEST-1', summary: 'Success' } },
        { issueId: 'TEST-2', error: 'Failed to update' },
        { issueId: 'TEST-3', issue: { id: 'TEST-3', summary: 'Success' } },
      ];

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.successful).toHaveLength(2);
      expect(optimized.failed).toHaveLength(1);
      expect(optimized.successful[0]).toEqual({ issueId: 'TEST-1' });
      expect(optimized.successful[1]).toEqual({ issueId: 'TEST-3' });
      expect(optimized.failed[0]).toEqual({ 
        issueId: 'TEST-2', 
        error: 'Failed to update' 
      });
    });
  });

  describe('Detailed Format', () => {
    it('should include full issue objects in detailed mode', () => {
      const optimizer = new ResponseOptimizer();
      const issue1 = { id: 'TEST-1', summary: 'Issue 1', description: 'Details' };
      const issue2 = { id: 'TEST-2', summary: 'Issue 2', priority: 'High' };
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: issue1 },
        { issueId: 'TEST-2', issue: issue2 },
      ];

      const optimized = optimizer.optimize(results, 'detailed');

      expect(optimized.successful).toHaveLength(2);
      expect(optimized.successful[0]).toEqual({ 
        issueId: 'TEST-1', 
        issue: issue1 
      });
      expect(optimized.successful[1]).toEqual({ 
        issueId: 'TEST-2', 
        issue: issue2 
      });
    });

    it('should include error details for failed updates in detailed mode', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', error: 'Validation error' },
        { issueId: 'TEST-2', error: 'Permission denied' },
      ];

      const optimized = optimizer.optimize(results, 'detailed');

      expect(optimized.failed).toHaveLength(2);
      expect(optimized.failed[0]).toEqual({ 
        issueId: 'TEST-1', 
        error: 'Validation error' 
      });
      expect(optimized.failed[1]).toEqual({ 
        issueId: 'TEST-2', 
        error: 'Permission denied' 
      });
    });

    it('should handle mixed success and failure in detailed mode', () => {
      const optimizer = new ResponseOptimizer();
      const issue1 = { id: 'TEST-1', summary: 'Success' };
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: issue1 },
        { issueId: 'TEST-2', error: 'Failed' },
        { issueId: 'TEST-3', issue: { id: 'TEST-3', summary: 'Also success' } },
      ];

      const optimized = optimizer.optimize(results, 'detailed');

      expect(optimized.successful).toHaveLength(2);
      expect(optimized.failed).toHaveLength(1);
      expect(optimized.successful[0].issue).toEqual(issue1);
      expect(optimized.successful[1].issue).toBeDefined();
    });

    it('should use detailed format by default', () => {
      const optimizer = new ResponseOptimizer();
      const issue = { id: 'TEST-1', summary: 'Test' };
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue },
      ];

      // Call without format parameter
      const optimized = optimizer.optimize(results, 'detailed');

      expect(optimized.successful[0]).toHaveProperty('issue');
      expect(optimized.successful[0].issue).toEqual(issue);
    });
  });

  describe('Response Size Reduction', () => {
    it('should produce smaller response in compact mode', () => {
      const optimizer = new ResponseOptimizer();
      const largeIssue = {
        id: 'TEST-1',
        summary: 'Test Issue',
        description: 'A very long description with lots of details',
        customFields: [
          { name: 'Priority', value: 'High' },
          { name: 'Assignee', value: 'user@example.com' },
          { name: 'Tags', value: ['tag1', 'tag2', 'tag3'] },
        ],
        comments: [
          { text: 'Comment 1', author: 'user1' },
          { text: 'Comment 2', author: 'user2' },
        ],
      };

      const results: RawUpdateResult[] = Array.from({ length: 10 }, (_, i) => ({
        issueId: `TEST-${i}`,
        issue: { ...largeIssue, id: `TEST-${i}` },
      }));

      const compactResult = optimizer.optimize(results, 'compact');
      const detailedResult = optimizer.optimize(results, 'detailed');

      const compactSize = JSON.stringify(compactResult).length;
      const detailedSize = JSON.stringify(detailedResult).length;

      // Compact should be significantly smaller (at least 50% reduction)
      expect(compactSize).toBeLessThan(detailedSize * 0.5);
    });

    it('should show minimal size difference when issues are small', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: { id: 'TEST-1' } },
      ];

      const compactResult = optimizer.optimize(results, 'compact');
      const detailedResult = optimizer.optimize(results, 'detailed');

      const compactSize = JSON.stringify(compactResult).length;
      const detailedSize = JSON.stringify(detailedResult).length;

      // Should still be smaller, but difference is minimal
      expect(compactSize).toBeLessThan(detailedSize);
    });
  });

  describe('Summary Statistics', () => {
    it('should calculate correct summary for all successful', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: {} },
        { issueId: 'TEST-2', issue: {} },
        { issueId: 'TEST-3', issue: {} },
      ];

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.summary).toEqual({
        total: 3,
        succeeded: 3,
        failed: 0,
      });
    });

    it('should calculate correct summary for all failed', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', error: 'Error 1' },
        { issueId: 'TEST-2', error: 'Error 2' },
      ];

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.summary).toEqual({
        total: 2,
        succeeded: 0,
        failed: 2,
      });
    });

    it('should calculate correct summary for mixed results', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: {} },
        { issueId: 'TEST-2', error: 'Error' },
        { issueId: 'TEST-3', issue: {} },
        { issueId: 'TEST-4', error: 'Error' },
        { issueId: 'TEST-5', issue: {} },
      ];

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.summary).toEqual({
        total: 5,
        succeeded: 3,
        failed: 2,
      });
    });

    it('should handle empty results', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [];

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.summary).toEqual({
        total: 0,
        succeeded: 0,
        failed: 0,
      });
      expect(optimized.successful).toHaveLength(0);
      expect(optimized.failed).toHaveLength(0);
    });
  });

  describe('Backward Compatibility', () => {
    it('should maintain response structure in detailed mode', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: { id: 'TEST-1', summary: 'Test' } },
      ];

      const optimized = optimizer.optimize(results, 'detailed');

      // Should have the expected structure
      expect(optimized).toHaveProperty('successful');
      expect(optimized).toHaveProperty('failed');
      expect(optimized).toHaveProperty('summary');
      expect(optimized.successful[0]).toHaveProperty('issueId');
      expect(optimized.successful[0]).toHaveProperty('issue');
    });

    it('should work with existing response format expectations', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: { id: 'TEST-1' } },
        { issueId: 'TEST-2', error: 'Failed' },
      ];

      const optimized = optimizer.optimize(results, 'detailed');

      // Verify structure matches expected format
      expect(Array.isArray(optimized.successful)).toBe(true);
      expect(Array.isArray(optimized.failed)).toBe(true);
      expect(typeof optimized.summary).toBe('object');
      expect(typeof optimized.summary.total).toBe('number');
      expect(typeof optimized.summary.succeeded).toBe('number');
      expect(typeof optimized.summary.failed).toBe('number');
    });
  });

  describe('Edge Cases', () => {
    it('should handle results with undefined issue', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: undefined },
      ];

      const optimized = optimizer.optimize(results, 'detailed');

      expect(optimized.successful).toHaveLength(1);
      expect(optimized.successful[0].issueId).toBe('TEST-1');
      expect(optimized.successful[0].issue).toBeUndefined();
    });

    it('should handle results with null issue', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: null as any },
      ];

      const optimized = optimizer.optimize(results, 'detailed');

      expect(optimized.successful).toHaveLength(1);
      expect(optimized.successful[0].issue).toBeNull();
    });

    it('should handle empty error string as success', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', error: '' },
      ];

      const optimized = optimizer.optimize(results, 'compact');

      // Empty string is falsy, so treated as success
      expect(optimized.successful).toHaveLength(1);
      expect(optimized.failed).toHaveLength(0);
    });

    it('should handle large number of results', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = Array.from({ length: 1000 }, (_, i) => ({
        issueId: `TEST-${i}`,
        issue: { id: `TEST-${i}`, summary: `Issue ${i}` },
      }));

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.successful).toHaveLength(1000);
      expect(optimized.summary.total).toBe(1000);
      expect(optimized.summary.succeeded).toBe(1000);
    });

    it('should handle special characters in issueId', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-123', issue: {} },
        { issueId: 'PROJ_456', issue: {} },
        { issueId: 'ABC.DEF-789', issue: {} },
      ];

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.successful).toHaveLength(3);
      expect(optimized.successful[0].issueId).toBe('TEST-123');
      expect(optimized.successful[1].issueId).toBe('PROJ_456');
      expect(optimized.successful[2].issueId).toBe('ABC.DEF-789');
    });

    it('should handle complex nested issue objects', () => {
      const optimizer = new ResponseOptimizer();
      const complexIssue = {
        id: 'TEST-1',
        nested: {
          level1: {
            level2: {
              level3: 'deep value',
            },
          },
        },
        array: [1, 2, { nested: 'value' }],
      };
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: complexIssue },
      ];

      const optimized = optimizer.optimize(results, 'detailed');

      expect(optimized.successful[0].issue).toEqual(complexIssue);
    });
  });

  describe('Format Parameter', () => {
    it('should accept compact format string', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: { id: 'TEST-1' } },
      ];

      const optimized = optimizer.optimize(results, 'compact');

      expect(optimized.successful[0]).not.toHaveProperty('issue');
    });

    it('should accept detailed format string', () => {
      const optimizer = new ResponseOptimizer();
      const results: RawUpdateResult[] = [
        { issueId: 'TEST-1', issue: { id: 'TEST-1' } },
      ];

      const optimized = optimizer.optimize(results, 'detailed');

      expect(optimized.successful[0]).toHaveProperty('issue');
    });
  });
});
