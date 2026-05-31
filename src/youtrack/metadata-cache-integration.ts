/**
 * Metadata Cache Integration for YouTrack Operations
 * 
 * Provides cache-aware wrappers for project metadata fetching to reduce
 * redundant API calls and improve performance.
 */

import { MetadataCache, IMetadataCache } from '../performance/metadata-cache.js';
import { getYouTrackClient } from './client.js';
import { Project } from './types.js';
import { MCPError, ErrorType } from '../error-handling.js';
import { createLogger, LogLevel } from '../logging/logger.js';
import { invalidateTagCache } from './articles.js';

const logger = createLogger('MetadataCacheIntegration', LogLevel.INFO);

// Singleton cache instance
let cacheInstance: IMetadataCache | null = null;

/**
 * Get or create the metadata cache instance
 */
export function getMetadataCache(): IMetadataCache {
  if (!cacheInstance) {
    cacheInstance = new MetadataCache();
    logger.info('Metadata cache initialized');
  }
  return cacheInstance;
}

/**
 * Reset the cache instance (useful for testing)
 */
export function resetMetadataCache(): void {
  if (cacheInstance) {
    cacheInstance.destroy();
    cacheInstance = null;
    logger.info('Metadata cache reset');
  }
}

/**
 * Cache-aware wrapper for finding project by key
 * Returns the project ID for the given project key
 */
export async function findProjectByKeyCached(shortName: string): Promise<string> {
  const cache = getMetadataCache();
  const cacheKey = `project:${shortName}`;

  try {
    logger.debug('Finding project by key (cached)', { projectKey: shortName });

    const projectId = await cache.get(cacheKey, async () => {
      logger.debug('Cache miss - fetching project from API', { projectKey: shortName });
      
      const client = getYouTrackClient();
      const data = await client.request(`/api/admin/projects?fields=id,shortName&query=${encodeURIComponent(shortName)}`);
      const match = (data || []).find((p: any) => p.shortName === shortName);

      if (!match) {
        throw new MCPError(
          `Project not found for key ${shortName}`,
          ErrorType.YOUTRACK_API_ERROR,
          {
            code: "PROJECT_NOT_FOUND",
            details: { projectKey: shortName },
            suggestions: [
              "Check if the project key is correct",
              "Verify the project exists in YouTrack",
              "Use listProjects to see available projects"
            ]
          }
        );
      }

      logger.debug('Project fetched from API', { projectKey: shortName, projectId: match.id });
      return match.id;
    });

    logger.debug('Project found', { projectKey: shortName, projectId });
    return projectId;

  } catch (error) {
    logger.error('Failed to find project', {
      operation: 'findProjectByKeyCached',
      projectKey: shortName,
      error: error instanceof Error ? error.message : String(error)
    });

    // Re-throw MCP errors as-is
    if (error instanceof MCPError) {
      throw error;
    }

    // Wrap other errors
    throw new MCPError(
      `Failed to find project: ${error instanceof Error ? error.message : String(error)}`,
      ErrorType.YOUTRACK_API_ERROR,
      {
        code: "PROJECT_LOOKUP_FAILED",
        details: { projectKey: shortName },
        suggestions: [
          "Check network connectivity",
          "Verify YouTrack server is accessible",
          "Check server logs for more details"
        ]
      }
    );
  }
}

/**
 * Cache-aware wrapper for getting full project details
 */
export async function getProjectCached(projectKey: string): Promise<Project> {
  const cache = getMetadataCache();
  const cacheKey = `project:details:${projectKey}`;

  try {
    logger.debug('Getting project details (cached)', { projectKey });

    const project = await cache.get(cacheKey, async () => {
      logger.debug('Cache miss - fetching project details from API', { projectKey });
      
      const client = getYouTrackClient();
      const fields = client.getStandardFields('project');
      const data = await client.request(`/api/admin/projects?fields=${fields}`);
      const match = (data || []).find((p: any) => p.shortName === projectKey);

      if (!match) {
        throw new MCPError(
          `Project not found: ${projectKey}`,
          ErrorType.YOUTRACK_API_ERROR,
          {
            code: "PROJECT_NOT_FOUND",
            details: { projectKey },
            suggestions: [
              "Check if the project key is correct",
              "Verify the project exists in YouTrack",
              "Use listProjects to see available projects"
            ]
          }
        );
      }

      logger.debug('Project details fetched from API', { projectKey, projectId: match.id });
      return match;
    });

    return project;

  } catch (error) {
    logger.error('Failed to get project details', {
      operation: 'getProjectCached',
      projectKey,
      error: error instanceof Error ? error.message : String(error)
    });

    if (error instanceof MCPError) {
      throw error;
    }

    throw new MCPError(
      `Failed to get project details: ${error instanceof Error ? error.message : String(error)}`,
      ErrorType.YOUTRACK_API_ERROR,
      {
        code: "PROJECT_DETAILS_FAILED",
        details: { projectKey },
        suggestions: [
          "Check network connectivity",
          "Verify YouTrack server is accessible"
        ]
      }
    );
  }
}

/**
 * Cache-aware wrapper for getting project custom fields
 */
export async function getProjectCustomFieldsCached(projectId: string): Promise<any[]> {
  const cache = getMetadataCache();
  const cacheKey = `project:customFields:${projectId}`;

  try {
    logger.debug('Getting project custom fields (cached)', { projectId });

    const customFields = await cache.get(cacheKey, async () => {
      logger.debug('Cache miss - fetching custom fields from API', { projectId });
      
      const client = getYouTrackClient();
      const data = await client.request(
        `/api/admin/projects/${projectId}/customFields?fields=id,field(name,fieldType(valueType)),bundle(values(name))`
      );

      logger.debug('Custom fields fetched from API', { projectId, fieldCount: data?.length || 0 });
      return data || [];
    });

    return customFields;

  } catch (error) {
    logger.error('Failed to get project custom fields', {
      operation: 'getProjectCustomFieldsCached',
      projectId,
      error: error instanceof Error ? error.message : String(error)
    });

    // Return empty array on error to allow operations to continue
    return [];
  }
}

/**
 * Cache-aware wrapper for getting project states
 */
export async function getProjectStatesCached(projectKey: string): Promise<any[]> {
  const cache = getMetadataCache();
  const cacheKey = `project:states:${projectKey}`;

  try {
    logger.debug('Getting project states (cached)', { projectKey });

    const states = await cache.get(cacheKey, async () => {
      logger.debug('Cache miss - fetching states from API', { projectKey });
      
      const project = await getProjectCached(projectKey);
      const client = getYouTrackClient();
      const data = await client.request(
        `/api/admin/projects/${project.id}/customFields?fields=field(name,fieldType(valueType)),bundle(values(name))`
      );

      logger.debug('States fetched from API', { projectKey, stateCount: data?.length || 0 });
      return data || [];
    });

    return states;

  } catch (error) {
    logger.error('Failed to get project states', {
      operation: 'getProjectStatesCached',
      projectKey,
      error: error instanceof Error ? error.message : String(error)
    });

    // Return empty array on error to allow operations to continue
    return [];
  }
}

/**
 * Invalidate cache for a specific project
 */
export function invalidateProjectCache(projectKey: string): void {
  const cache = getMetadataCache();

  // Invalidate all cache entries related to this project
  cache.invalidate(`project:${projectKey}`);
  cache.invalidate(`project:details:${projectKey}`);
  cache.invalidate(`project:states:${projectKey}`);

  // Invalidate the tag cache in articles.ts — it maintains a separate Map
  // keyed by projectId, so we need to resolve the key first.
  // Since we only have the key here (not the ID), invalidate by key pattern too.
  invalidateTagCache(projectKey);

  logger.info('Project cache invalidated', { projectKey });
}

/**
 * Invalidate cache for project custom fields
 */
export function invalidateProjectCustomFieldsCache(projectId: string): void {
  const cache = getMetadataCache();
  cache.invalidate(`project:customFields:${projectId}`);
  
  logger.info('Project custom fields cache invalidated', { projectId });
}

/**
 * Warm up cache with common projects
 * This should be called on server startup to pre-populate the cache
 */
export async function warmupCache(projectKeys?: string[]): Promise<void> {
  logger.info('Starting cache warmup', { projectCount: projectKeys?.length || 'all' });

  try {
    const client = getYouTrackClient();
    
    // If no specific projects provided, fetch all projects
    let projects: Project[];
    if (projectKeys && projectKeys.length > 0) {
      // Fetch specific projects
      const fields = client.getStandardFields('project');
      const allProjects = await client.request(`/api/admin/projects?fields=${fields}`);
      projects = allProjects.filter((p: Project) => projectKeys.includes(p.shortName));
    } else {
      // Fetch all projects
      const fields = client.getStandardFields('project');
      projects = await client.request(`/api/admin/projects?fields=${fields}`);
    }

    logger.info('Warming up cache for projects', { projectCount: projects.length });

    // Pre-populate cache with project data
    const cache = getMetadataCache();
    for (const project of projects) {
      // Cache project ID lookup
      const idCacheKey = `project:${project.shortName}`;
      await cache.get(idCacheKey, async () => project.id);

      // Cache project details
      const detailsCacheKey = `project:details:${project.shortName}`;
      await cache.get(detailsCacheKey, async () => project);

      logger.debug('Project cached', { projectKey: project.shortName });
    }

    const stats = cache.getStats();
    logger.info('Cache warmup completed', {
      projectCount: projects.length,
      cacheSize: stats.size,
      hitRate: stats.hitRate
    });

  } catch (error) {
    logger.error('Cache warmup failed', {
      error: error instanceof Error ? error.message : String(error)
    });
    // Don't throw - warmup failure shouldn't prevent server startup
  }
}

/**
 * Get cache statistics
 */
export function getCacheStats() {
  const cache = getMetadataCache();
  return cache.getStats();
}
