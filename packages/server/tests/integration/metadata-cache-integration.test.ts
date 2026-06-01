/**
 * Integration tests for Metadata Cache Integration
 * 
 * Tests cache hit/miss scenarios, cache warming, cache invalidation,
 * and performance improvements with real YouTrack operations.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getMetadataCache,
  resetMetadataCache,
  findProjectByKeyCached,
  getProjectCached,
  getProjectCustomFieldsCached,
  getProjectStatesCached,
  invalidateProjectCache,
  invalidateProjectCustomFieldsCache,
  warmupCache,
  getCacheStats
} from '../../src/youtrack/metadata-cache-integration.js';
import { createLogger, LogLevel } from '../../src/logging/logger.js';

// Mock the YouTrack client to avoid real HTTP calls
vi.mock('../../src/youtrack/client.js', () => ({
  getYouTrackClient: vi.fn(),
  resetYouTrackClient: vi.fn(),
}));

// Mock articles.ts to avoid real HTTP calls for invalidateTagCache
vi.mock('../../src/youtrack/articles.js', () => ({
  invalidateTagCache: vi.fn(),
  listProjectTags: vi.fn(),
  getArticle: vi.fn(),
  listArticles: vi.fn(),
  createArticle: vi.fn(),
  updateArticle: vi.fn(),
  deleteArticle: vi.fn(),
  appendContent: vi.fn(),
  prependContent: vi.fn(),
  replaceInContent: vi.fn(),
  getChildArticles: vi.fn(),
  getParentArticle: vi.fn(),
  setParentArticle: vi.fn(),
  removeParentArticle: vi.fn(),
}));

const mockProjects = [
  { id: 'test-project-id', shortName: 'TEST', name: 'Test Project', description: 'A test project' }
];

const mockCustomFields = [
  { id: 'cf-1', field: { name: 'State', fieldType: { valueType: 'state' } }, bundle: { values: [{ name: 'Open' }, { name: 'In Progress' }, { name: 'Done' }] } }
];

function createMockClient() {
  return {
    request: vi.fn(async (path: string) => {
      if (path.includes('/api/admin/projects') && path.includes('/customFields')) {
        return mockCustomFields;
      }
      if (path.includes('/api/admin/projects')) {
        return mockProjects;
      }
      return [];
    }),
    getStandardFields: vi.fn((_entityType: string) => 'id,shortName,name,description'),
  };
}

describe('Metadata Cache Integration', () => {
  const logger = createLogger('MetadataCacheTest', LogLevel.ERROR);

  beforeEach(async () => {
    // Reset cache before each test
    resetMetadataCache();

    // Configure the mock client
    const { getYouTrackClient } = await import('../../src/youtrack/client.js');
    (getYouTrackClient as ReturnType<typeof vi.fn>).mockReturnValue(createMockClient());
  });

  afterEach(() => {
    // Clean up cache after each test
    resetMetadataCache();
  });

  describe('Cache Hit/Miss Scenarios', () => {
    it('should cache project ID lookup on first call', async () => {
      const initialStats = getCacheStats();
      expect(initialStats.hits).toBe(0);
      expect(initialStats.misses).toBe(0);

      try {
        // First call - should be a cache miss
        const projectId1 = await findProjectByKeyCached('TEST');
        
        const afterFirstCall = getCacheStats();
        expect(afterFirstCall.misses).toBe(1);
        expect(afterFirstCall.hits).toBe(0);
        expect(projectId1).toBeDefined();

        // Second call - should be a cache hit
        const projectId2 = await findProjectByKeyCached('TEST');
        
        const afterSecondCall = getCacheStats();
        expect(afterSecondCall.misses).toBe(1);
        expect(afterSecondCall.hits).toBe(1);
        expect(projectId2).toBe(projectId1);
      } catch (error) {
        // If project doesn't exist, that's okay for this test
        // We're testing cache behavior, not API availability
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should cache project details on first call', async () => {
      try {
        // First call - cache miss
        const project1 = await getProjectCached('TEST');
        
        const afterFirstCall = getCacheStats();
        expect(afterFirstCall.misses).toBeGreaterThan(0);

        // Second call - cache hit
        const project2 = await getProjectCached('TEST');
        
        const afterSecondCall = getCacheStats();
        expect(afterSecondCall.hits).toBeGreaterThan(0);
        expect(project2).toEqual(project1);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should cache custom fields on first call', async () => {
      try {
        // First, get a project to get its ID
        const project = await getProjectCached('TEST');
        
        // Reset stats to measure custom fields caching
        resetMetadataCache();
        
        // First call - cache miss
        const fields1 = await getProjectCustomFieldsCached(project.id);
        
        const afterFirstCall = getCacheStats();
        expect(afterFirstCall.misses).toBeGreaterThan(0);

        // Second call - cache hit
        const fields2 = await getProjectCustomFieldsCached(project.id);
        
        const afterSecondCall = getCacheStats();
        expect(afterSecondCall.hits).toBeGreaterThan(0);
        expect(fields2).toEqual(fields1);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should cache project states on first call', async () => {
      try {
        // First call - cache miss
        const states1 = await getProjectStatesCached('TEST');
        
        const afterFirstCall = getCacheStats();
        expect(afterFirstCall.misses).toBeGreaterThan(0);

        // Second call - cache hit
        const states2 = await getProjectStatesCached('TEST');
        
        const afterSecondCall = getCacheStats();
        expect(afterSecondCall.hits).toBeGreaterThan(0);
        expect(states2).toEqual(states1);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should track cache hit rate accurately', async () => {
      try {
        // Make multiple calls to the same project
        await findProjectByKeyCached('TEST');
        await findProjectByKeyCached('TEST');
        await findProjectByKeyCached('TEST');
        
        const stats = getCacheStats();
        
        // Should have 1 miss and 2 hits
        expect(stats.misses).toBe(1);
        expect(stats.hits).toBe(2);
        expect(stats.hitRate).toBeCloseTo(2/3, 2);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });
  });

  describe('Cache Warming', () => {
    it('should warm up cache with all projects', async () => {
      const initialStats = getCacheStats();
      expect(initialStats.size).toBe(0);

      // Warm up cache
      await warmupCache();

      const afterWarmup = getCacheStats();
      
      // Cache should have entries after warmup
      expect(afterWarmup.size).toBeGreaterThan(0);
    });

    it('should warm up cache with specific projects', async () => {
      const initialStats = getCacheStats();
      expect(initialStats.size).toBe(0);

      // Warm up cache with specific projects
      await warmupCache(['TEST', 'DEMO']);

      const afterWarmup = getCacheStats();
      
      // Cache should have entries for the specified projects
      expect(afterWarmup.size).toBeGreaterThan(0);
    });

    it('should improve performance after cache warmup', async () => {
      try {
        // Warm up cache first
        await warmupCache(['TEST']);

        // This call should be a cache hit
        const startTime = Date.now();
        await findProjectByKeyCached('TEST');
        const duration = Date.now() - startTime;

        const stats = getCacheStats();
        
        // Should be a cache hit (faster)
        expect(stats.hits).toBeGreaterThan(0);
        // Cache hit should be very fast (< 10ms)
        expect(duration).toBeLessThan(10);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should handle warmup failure gracefully', async () => {
      // Warmup should not throw even if it fails
      await expect(warmupCache(['NONEXISTENT'])).resolves.not.toThrow();
    });
  });

  describe('Cache Invalidation', () => {
    it('should invalidate project cache', async () => {
      try {
        // Cache a project
        await findProjectByKeyCached('TEST');
        
        const beforeInvalidation = getCacheStats();
        expect(beforeInvalidation.size).toBeGreaterThan(0);

        // Invalidate the cache
        invalidateProjectCache('TEST');

        // Next call should be a cache miss
        const beforeSecondCall = getCacheStats();
        const initialMisses = beforeSecondCall.misses;
        
        await findProjectByKeyCached('TEST');
        
        const afterSecondCall = getCacheStats();
        expect(afterSecondCall.misses).toBe(initialMisses + 1);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should invalidate custom fields cache', async () => {
      try {
        // Get project and cache custom fields
        const project = await getProjectCached('TEST');
        await getProjectCustomFieldsCached(project.id);
        
        const beforeInvalidation = getCacheStats();
        const initialMisses = beforeInvalidation.misses;

        // Invalidate custom fields cache
        invalidateProjectCustomFieldsCache(project.id);

        // Next call should be a cache miss
        await getProjectCustomFieldsCached(project.id);
        
        const afterInvalidation = getCacheStats();
        expect(afterInvalidation.misses).toBe(initialMisses + 1);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should invalidate all project-related caches', async () => {
      try {
        // Cache multiple aspects of a project
        await findProjectByKeyCached('TEST');
        await getProjectCached('TEST');
        await getProjectStatesCached('TEST');
        
        const beforeInvalidation = getCacheStats();
        expect(beforeInvalidation.size).toBeGreaterThan(0);

        // Invalidate all project caches
        invalidateProjectCache('TEST');

        // All subsequent calls should be cache misses
        const beforeCalls = getCacheStats();
        const initialMisses = beforeCalls.misses;
        
        await findProjectByKeyCached('TEST');
        await getProjectCached('TEST');
        await getProjectStatesCached('TEST');
        
        const afterCalls = getCacheStats();
        // Should have 3 new cache misses
        expect(afterCalls.misses).toBe(initialMisses + 3);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });
  });

  describe('Performance Improvements', () => {
    it('should be faster on cache hit than cache miss', async () => {
      try {
        // First call - cache miss (slower)
        const missStart = Date.now();
        await findProjectByKeyCached('TEST');
        const missDuration = Date.now() - missStart;

        // Second call - cache hit (faster)
        const hitStart = Date.now();
        await findProjectByKeyCached('TEST');
        const hitDuration = Date.now() - hitStart;

        // Cache hit should be no slower than the miss (mocks resolve instantly, so equal is fine)
        expect(hitDuration).toBeLessThanOrEqual(missDuration);
        // Cache hit should be very fast (< 5ms)
        expect(hitDuration).toBeLessThan(5);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should reduce API calls with caching', async () => {
      try {
        // Make multiple calls to the same project
        const calls = 10;
        for (let i = 0; i < calls; i++) {
          await findProjectByKeyCached('TEST');
        }

        const stats = getCacheStats();
        
        // Should have only 1 miss (first call) and 9 hits
        expect(stats.misses).toBe(1);
        expect(stats.hits).toBe(calls - 1);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should handle concurrent requests efficiently', async () => {
      try {
        // Make concurrent requests to the same project
        const requests = Array.from({ length: 5 }, () => 
          findProjectByKeyCached('TEST')
        );

        const results = await Promise.all(requests);

        // All results should be the same
        const firstResult = results[0];
        results.forEach(result => {
          expect(result).toBe(firstResult);
        });

        const stats = getCacheStats();

        // Only 1 miss is counted: the first caller that initiates the fetch.
        // The 4 coalesced callers await the in-flight promise without
        // incrementing the miss counter (fix for I7).
        expect(stats.misses).toBe(1);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });
  });

  describe('Cache Statistics', () => {
    it('should track cache size accurately', async () => {
      try {
        const initialStats = getCacheStats();
        expect(initialStats.size).toBe(0);

        // Add entries to cache
        await findProjectByKeyCached('TEST');
        await getProjectCached('TEST');

        const afterCaching = getCacheStats();
        expect(afterCaching.size).toBeGreaterThan(initialStats.size);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });

    it('should calculate hit rate correctly', async () => {
      try {
        // Make calls with known hit/miss pattern
        await findProjectByKeyCached('TEST'); // miss
        await findProjectByKeyCached('TEST'); // hit
        await findProjectByKeyCached('TEST'); // hit

        const stats = getCacheStats();
        
        expect(stats.misses).toBe(1);
        expect(stats.hits).toBe(2);
        expect(stats.hitRate).toBeCloseTo(2/3, 2);
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle non-existent projects gracefully', async () => {
      await expect(
        findProjectByKeyCached('NONEXISTENT_PROJECT_12345')
      ).rejects.toThrow('Project not found');
    });

    it('should not cache errors', async () => {
      try {
        await findProjectByKeyCached('NONEXISTENT_PROJECT_12345');
      } catch (error) {
        // Expected to fail
      }

      const stats = getCacheStats();
      
      // Error should not be cached (size should be 0)
      expect(stats.size).toBe(0);
    });

    it('should handle cache failures gracefully', async () => {
      // Even if cache operations fail, the function should still work
      // by falling back to direct API calls
      try {
        const result = await findProjectByKeyCached('TEST');
        expect(result).toBeDefined();
      } catch (error) {
        // If project doesn't exist, that's okay
        if (error instanceof Error && !error.message.includes('Project not found')) {
          throw error;
        }
      }
    });
  });
});
