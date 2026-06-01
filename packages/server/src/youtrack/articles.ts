// Article management operations

import { getYouTrackClient } from "./client.js";
import { YouTrackArticle, ArticleCreateInput, ArticleUpdateInput, YouTrackTag } from "./types.js";
import { LIMITS } from "../config/index.js";
import { MCPError, ErrorType, YouTrackErrorHandler } from "../error-handling.js";
import { createLogger, LogLevel } from "../logging/logger.js";
import { findProjectByKeyCached } from "./metadata-cache-integration.js";

const client = () => getYouTrackClient();
const logger = createLogger('YouTrackArticles', LogLevel.INFO);

/**
 * Tag cache entry structure
 */
interface TagCacheEntry {
  projectId: string;
  tags: YouTrackTag[];
  timestamp: number;
}

/**
 * In-memory cache for project tags
 */
const tagCache = new Map<string, TagCacheEntry>();

/**
 * Tag cache time-to-live (5 minutes)
 */
const TAG_CACHE_TTL = 5 * 60 * 1000;

/**
 * Invalidate cached tags for a specific project.
 * Called by invalidateProjectCache() in metadata-cache-integration.ts
 * to keep the tag cache coordinated with the metadata cache.
 */
export function invalidateTagCache(projectId: string): void {
  tagCache.delete(projectId);
  logger.debug('Tag cache invalidated', { projectId });
}

/**
 * List all tags for a project
 * Uses caching to reduce API calls
 * 
 * @param projectKey - The project key (e.g., "TH", "PROJ")
 * @returns Promise resolving to array of tag objects with id and name fields
 * @throws {MCPError} If the project doesn't exist or API request fails
 */
export async function listProjectTags(projectKey: string): Promise<YouTrackTag[]> {
  try {
    logger.debug('Listing project tags', { projectKey });
    
    // Tags in YouTrack are global (not per-project). Use a single shared cache key.
    const GLOBAL_TAG_CACHE_KEY = '__global__';

    // Check tag cache
    const cached = tagCache.get(GLOBAL_TAG_CACHE_KEY);
    if (cached && (Date.now() - cached.timestamp) < TAG_CACHE_TTL) {
      logger.debug('Using cached tags', { projectKey, count: cached.tags.length });
      return cached.tags;
    }

    // Fetch tags from global API
    const tags = await client().request(`/api/tags?fields=id,name`);

    // Update cache
    tagCache.set(GLOBAL_TAG_CACHE_KEY, {
      projectId: GLOBAL_TAG_CACHE_KEY,
      tags,
      timestamp: Date.now()
    });
    
    logger.info('Project tags retrieved', { projectKey, count: tags.length });
    
    return tags;
  } catch (error) {
    logger.error('Failed to list project tags', {
      operation: 'listProjectTags',
      projectKey,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'listProjectTags');
    }
    
    throw error;
  }
}

/**
 * Resolve tag names to tag IDs for a project
 * Uses exact case-sensitive matching
 * 
 * @param projectKey - The project key (e.g., "TH", "PROJ")
 * @param tagNames - Array of tag names to resolve
 * @returns Promise resolving to array of tag objects with id field
 * @throws {MCPError} If any tag name is not found
 */
async function resolveTagNames(
  projectKey: string,
  tagNames: string[]
): Promise<Array<{ id: string }>> {
  if (!tagNames || tagNames.length === 0) {
    return [];
  }
  
  try {
    logger.debug('Resolving tag names', { projectKey, tagNames });
    
    // Get all available tags for the project
    const availableTags = await listProjectTags(projectKey);
    
    // Build name-to-id map for exact matching
    const tagMap = new Map<string, string>();
    availableTags.forEach(tag => {
      tagMap.set(tag.name, tag.id);
    });
    
    // Resolve each tag name
    const resolvedTags: Array<{ id: string }> = [];
    const invalidTags: string[] = [];
    
    for (const tagName of tagNames) {
      const tagId = tagMap.get(tagName);
      if (tagId) {
        resolvedTags.push({ id: tagId });
      } else {
        invalidTags.push(tagName);
      }
    }
    
    // If any tags are invalid, throw error with helpful message
    if (invalidTags.length > 0) {
      const availableTagNames = availableTags.map(t => t.name);
      throw new MCPError(
        `Invalid tag name(s): ${invalidTags.join(', ')}`,
        ErrorType.PARAMETER_ERROR,
        {
          code: "INVALID_TAG_NAMES",
          details: {
            invalidTags,
            availableTags: availableTagNames,
            projectKey
          },
          suggestions: [
            `Use manageArticles with action 'listTags' to see available tags for project ${projectKey}`,
            availableTagNames.length > 0
              ? `Available tags: ${availableTagNames.join(', ')}`
              : `Project ${projectKey} has no tags. Create tags in YouTrack first or omit the tags parameter.`
          ]
        }
      );
    }
    
    logger.debug('Tag names resolved successfully', { 
      projectKey, 
      count: resolvedTags.length 
    });
    
    return resolvedTags;
  } catch (error) {
    // If it's already an MCPError, rethrow it
    if (error instanceof MCPError) {
      throw error;
    }
    
    logger.error('Failed to resolve tag names', {
      operation: 'resolveTagNames',
      projectKey,
      tagNames,
      error: error instanceof Error ? error.message : String(error)
    });
    
    throw YouTrackErrorHandler.handleYouTrackError(error, 'resolveTagNames');
  }
}

/**
 * Ensure article metadata is accurate
 * If hasContent/contentLength are incorrect, fetch fresh data
 * 
 * @param article - The article object to check
 * @param articleId - The article ID for fetching if needed
 * @returns Promise resolving to article with accurate metadata
 */
async function ensureAccurateMetadata(
  article: YouTrackArticle,
  articleId: string
): Promise<YouTrackArticle> {
  // If response includes content, compute metadata from it
  if (article.content !== undefined) {
    return {
      ...article,
      hasContent: !!article.content,
      contentLength: article.content?.length || 0
    };
  }
  
  // If response doesn't include content but claims hasContent=true,
  // we need to fetch to get accurate contentLength
  if (article.hasContent) {
    logger.debug('Fetching article for accurate metadata', { articleId });
    
    try {
      const fullArticle = await getArticle(articleId);
      return {
        ...article,
        hasContent: fullArticle.hasContent,
        contentLength: fullArticle.contentLength
      };
    } catch (error) {
      // If fetch fails, return original with warning in logs
      logger.warn('Could not fetch accurate metadata', { 
        articleId,
        error: error instanceof Error ? error.message : String(error)
      });
      return article;
    }
  }
  
  // No content, metadata is accurate
  return {
    ...article,
    hasContent: false,
    contentLength: 0
  };
}

/**
 * Ensure proper whitespace between content sections
 * Adds appropriate newlines for proper markdown formatting
 * 
 * @param before - The content that comes before
 * @param after - The content that comes after
 * @param addWhitespace - Whether to add whitespace (default: true)
 * @returns Combined content with proper whitespace
 */
function ensureProperWhitespace(
  before: string,
  after: string,
  addWhitespace: boolean = true
): string {
  // If whitespace handling is disabled, just concatenate
  if (!addWhitespace) {
    return before + after;
  }
  
  // If either section is empty, no whitespace needed
  if (!before || !after) {
    return before + after;
  }
  
  // Check if we need to add whitespace
  const beforeEndsWithNewline = before.endsWith('\n');
  const afterStartsWithNewline = after.startsWith('\n');
  
  // If neither has newlines, add two newlines for proper markdown spacing
  if (!beforeEndsWithNewline && !afterStartsWithNewline) {
    return before + '\n\n' + after;
  }
  
  // If only one has newline, add one more for proper spacing
  if (beforeEndsWithNewline !== afterStartsWithNewline) {
    return before + '\n' + after;
  }
  
  // Both have newlines, no additional whitespace needed
  return before + after;
}

/**
 * List all articles with optional pagination
 */
export async function listArticles(
  skip: number = 0,
  top: number = LIMITS.DEFAULT_ARTICLE_LIMIT
): Promise<YouTrackArticle[]> {
  try {
    logger.debug('Listing articles', { skip, top });
    
    // Exclude content field for performance
    const fields = client().getStandardFields('article', false);
    const articles = await client().request(
      `/api/articles?fields=${fields}&$skip=${skip}&$top=${top}`
    );
    
    logger.info(`Listed ${articles.length} articles`, { skip, top, count: articles.length });
    
    return articles.map((article: any) => client().transformArticle(article));
  } catch (error) {
    logger.error('Failed to list articles', {
      operation: 'listArticles',
      skip,
      top,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'listArticles');
    }
    
    throw error;
  }
}

/**
 * Get a specific article by ID with optional content pagination
 */
export async function getArticle(
  articleId: string,
  options?: {
    contentStart?: number;
    contentLength?: number;
  }
): Promise<YouTrackArticle> {
  try {
    logger.debug('Getting article', { articleId, options });
    
    // Include content when getting specific article
    const fields = client().getStandardFields('article', true);
    const article = await client().request(
      `/api/articles/${encodeURIComponent(articleId)}?fields=${fields}`
    );
    
    logger.info('Article retrieved successfully', { articleId });
    
    const transformed = client().transformArticle(article);
    
    // Apply content pagination if requested
    if (options?.contentStart !== undefined || options?.contentLength !== undefined) {
      const start = options.contentStart || 0;
      const content = transformed.content || '';
      const length = options.contentLength || content.length;
      
      return {
        ...transformed,
        content: content.substring(start, start + length),
        contentPagination: {
          totalLength: content.length,
          start,
          end: Math.min(start + length, content.length),
          hasMore: (start + length) < content.length
        }
      } as YouTrackArticle & {
        contentPagination: {
          totalLength: number;
          start: number;
          end: number;
          hasMore: boolean;
        };
      };
    }
    
    return transformed;
  } catch (error) {
    logger.error('Failed to get article', {
      operation: 'getArticle',
      articleId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'getArticle');
    }
    
    throw error;
  }
}

/**
 * Create a new article
 */
export async function createArticle(input: ArticleCreateInput): Promise<YouTrackArticle> {
  try {
    logger.debug('Creating article', { 
      projectKey: input.projectKey, 
      summary: input.summary,
      hasContent: !!input.content,
      hasParent: !!input.parentArticleId,
      hasTags: !!input.tags && input.tags.length > 0
    });
    
    // Resolve project ID from key using cache
    const projectId = await findProjectByKeyCached(input.projectKey);
    
    // Validate parent exists if provided, and capture internal ID
    let resolvedParentId: string | undefined;
    if (input.parentArticleId) {
      try {
        const parentArticle = await getArticle(input.parentArticleId);
        // Use the internal numeric id (e.g. "177-1"), not the readable id
        resolvedParentId = parentArticle.id;
      } catch (error) {
        throw new MCPError(
          `Parent article not found: ${input.parentArticleId}`,
          ErrorType.PARAMETER_ERROR,
          {
            code: "PARENT_NOT_FOUND",
            details: { parentArticleId: input.parentArticleId },
            suggestions: ["Verify the parent article ID exists", "Create the parent article first"]
          }
        );
      }
    }

    // Resolve tag names to IDs if provided
    const resolvedTags = input.tags && input.tags.length > 0
      ? await resolveTagNames(input.projectKey, input.tags)
      : undefined;

    // Build request body
    const body: any = {
      project: { id: projectId },
      summary: input.summary
    };

    if (input.content) body.content = input.content;
    if (input.visibility) body.visibility = input.visibility;
    if (resolvedTags && resolvedTags.length > 0) {
      body.tags = resolvedTags;
    }
    if (resolvedParentId) {
      body.parentArticle = { id: resolvedParentId };
    }
    
    // Request with content field to get accurate metadata
    const responseFields = client().getStandardFields('article', true);
    const article = await client().request(
      `/api/articles?fields=${responseFields}`,
      { method: "POST", body }
    );
    
    const transformed = client().transformArticle(article);
    
    // Ensure metadata is accurate
    const result = await ensureAccurateMetadata(transformed, article.id);
    
    logger.info('Article created successfully', { 
      projectKey: input.projectKey, 
      articleId: article.idReadable,
      parentArticleId: input.parentArticleId,
      tagCount: resolvedTags?.length || 0,
      hasContent: result.hasContent,
      contentLength: result.contentLength
    });
    
    return result;
  } catch (error) {
    logger.error('Failed to create article', {
      operation: 'createArticle',
      projectKey: input.projectKey,
      summary: input.summary,
      parentArticleId: input.parentArticleId,
      tags: input.tags,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'createArticle');
    }
    
    throw error;
  }
}

/**
 * Update an existing article
 */
export async function updateArticle(
  articleId: string,
  updates: ArticleUpdateInput
): Promise<YouTrackArticle> {
  try {
    logger.debug('Updating article', { 
      articleId, 
      updateFields: Object.keys(updates) 
    });
    
    // Check for circular reference when changing parent
    if (updates.parentArticleId !== undefined && updates.parentArticleId !== null) {
      const isCircular = await detectCircularReference(articleId, updates.parentArticleId);
      if (isCircular) {
        throw new MCPError(
          `Cannot update parent: would create circular reference`,
          ErrorType.PARAMETER_ERROR,
          {
            code: "CIRCULAR_REFERENCE",
            details: { articleId, parentArticleId: updates.parentArticleId },
            suggestions: [
              "Choose a different parent article",
              "Remove the existing parent-child relationship first"
            ]
          }
        );
      }
    }
    
    // Resolve tag names to IDs if provided
    // Also fetch the current article (needed for project key + parent ID resolution)
    let resolvedTags: Array<{ id: string }> | undefined;
    let resolvedParentId: string | null | undefined; // undefined = no change, null = remove

    // Fetch current article when tags or parent are being updated
    const needsCurrentArticle = updates.tags !== undefined || updates.parentArticleId !== undefined;
    const currentArticle = needsCurrentArticle ? await getArticle(articleId) : undefined;

    if (updates.tags !== undefined && currentArticle) {
      const projectKey = currentArticle.project.shortName;
      resolvedTags = updates.tags.length > 0
        ? await resolveTagNames(projectKey, updates.tags)
        : [];
    }

    if (updates.parentArticleId !== undefined) {
      if (updates.parentArticleId === null) {
        resolvedParentId = null; // explicit removal
      } else {
        // Resolve readable ID → internal numeric ID
        const parentArticle = await getArticle(updates.parentArticleId);
        resolvedParentId = parentArticle.id;
      }
    }

    // Build request body with only provided fields
    const body: any = {};

    if (updates.summary !== undefined) body.summary = updates.summary;
    if (updates.content !== undefined) body.content = updates.content;
    if (updates.visibility !== undefined) body.visibility = updates.visibility;
    if (resolvedTags !== undefined) {
      body.tags = resolvedTags;
    }
    if (resolvedParentId !== undefined) {
      body.parentArticle = resolvedParentId === null ? null : { id: resolvedParentId };
    }
    
    // Request with content field to get accurate metadata
    const responseFields = client().getStandardFields('article', true);
    const article = await client().request(
      `/api/articles/${encodeURIComponent(articleId)}?fields=${responseFields}`,
      { method: "POST", body }
    );
    
    const transformed = client().transformArticle(article);
    
    // Ensure metadata is accurate
    const result = await ensureAccurateMetadata(transformed, articleId);
    
    logger.info('Article updated successfully', { 
      articleId,
      parentArticleId: updates.parentArticleId,
      tagCount: resolvedTags?.length,
      hasContent: result.hasContent,
      contentLength: result.contentLength
    });
    
    return result;
  } catch (error) {
    logger.error('Failed to update article', {
      operation: 'updateArticle',
      articleId,
      updateFields: Object.keys(updates),
      tags: updates.tags,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'updateArticle');
    }
    
    throw error;
  }
}

/**
 * Delete an article
 */
export async function deleteArticle(articleId: string): Promise<void> {
  try {
    logger.debug('Deleting article', { articleId });
    
    await client().request(
      `/api/articles/${encodeURIComponent(articleId)}`,
      { method: "DELETE" }
    );
    
    logger.info('Article deleted successfully', { articleId });
  } catch (error) {
    logger.error('Failed to delete article', {
      operation: 'deleteArticle',
      articleId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'deleteArticle');
    }
    
    throw error;
  }
}

/**
 * Append content to end of article
 * Efficient for large articles - only sends the new content
 * Automatically handles whitespace for proper markdown formatting
 * 
 * @param articleId - The article ID
 * @param contentToAppend - The content to append
 * @param addWhitespace - Whether to automatically add whitespace (default: true)
 */
export async function appendContent(
  articleId: string,
  contentToAppend: string,
  addWhitespace: boolean = true
): Promise<YouTrackArticle> {
  try {
    logger.debug('Appending content to article', { 
      articleId, 
      appendLength: contentToAppend.length,
      addWhitespace
    });
    
    // Get current article content
    const currentArticle = await getArticle(articleId);
    
    // Append new content with proper whitespace
    const newContent = ensureProperWhitespace(
      currentArticle.content || '',
      contentToAppend,
      addWhitespace
    );
    
    // Update with combined content
    const result = await updateArticle(articleId, { content: newContent });
    
    // Ensure accurate metadata
    const accurateResult = await ensureAccurateMetadata(result, articleId);
    
    // Check if whitespace was added
    const expectedLengthWithoutWhitespace = (currentArticle.content?.length || 0) + contentToAppend.length;
    const whitespaceAdded = addWhitespace && newContent.length > expectedLengthWithoutWhitespace;
    
    logger.info('Content appended successfully', { 
      articleId,
      oldLength: currentArticle.content?.length || 0,
      newLength: newContent.length,
      contentLength: accurateResult.contentLength,
      addWhitespace,
      whitespaceAdded
    });
    
    return accurateResult;
  } catch (error) {
    logger.error('Failed to append content', {
      operation: 'appendContent',
      articleId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'appendContent');
    }
    
    throw error;
  }
}

/**
 * Prepend content to beginning of article
 * Efficient for large articles - only sends the new content
 * Automatically handles whitespace for proper markdown formatting
 * 
 * @param articleId - The article ID
 * @param contentToPrepend - The content to prepend
 * @param addWhitespace - Whether to automatically add whitespace (default: true)
 */
export async function prependContent(
  articleId: string,
  contentToPrepend: string,
  addWhitespace: boolean = true
): Promise<YouTrackArticle> {
  try {
    logger.debug('Prepending content to article', { 
      articleId, 
      prependLength: contentToPrepend.length,
      addWhitespace
    });
    
    // Get current article content
    const currentArticle = await getArticle(articleId);
    
    // Prepend new content with proper whitespace
    const newContent = ensureProperWhitespace(
      contentToPrepend,
      currentArticle.content || '',
      addWhitespace
    );
    
    // Update with combined content
    const result = await updateArticle(articleId, { content: newContent });
    
    // Ensure accurate metadata
    const accurateResult = await ensureAccurateMetadata(result, articleId);
    
    // Check if whitespace was added
    const expectedLengthWithoutWhitespace = (currentArticle.content?.length || 0) + contentToPrepend.length;
    const whitespaceAdded = addWhitespace && newContent.length > expectedLengthWithoutWhitespace;
    
    logger.info('Content prepended successfully', { 
      articleId,
      oldLength: currentArticle.content?.length || 0,
      newLength: newContent.length,
      contentLength: accurateResult.contentLength,
      addWhitespace,
      whitespaceAdded
    });
    
    return accurateResult;
  } catch (error) {
    logger.error('Failed to prepend content', {
      operation: 'prependContent',
      articleId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'prependContent');
    }
    
    throw error;
  }
}

/**
 * Replace text in article content
 * Efficient for large articles - uses string replacement
 */
export async function replaceInContent(
  articleId: string,
  searchText: string,
  replaceWith: string
): Promise<YouTrackArticle> {
  try {
    logger.debug('Replacing content in article', { 
      articleId, 
      searchLength: searchText.length,
      replaceLength: replaceWith.length
    });
    
    // Get current article content
    const currentArticle = await getArticle(articleId);
    
    if (!currentArticle.content) {
      throw new MCPError(
        `Article ${articleId} has no content to replace`,
        ErrorType.PARAMETER_ERROR,
        {
          code: "NO_CONTENT",
          details: { articleId },
          suggestions: ["Check if the article has content before attempting replacement"]
        }
      );
    }
    
    // Replace all occurrences
    const newContent = currentArticle.content.replaceAll(searchText, replaceWith);
    
    // Check if any replacements were made
    const replacementCount = (currentArticle.content.match(new RegExp(searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    
    if (replacementCount === 0) {
      logger.warn('No occurrences found to replace', { articleId, searchText });
    }
    
    // Update with modified content
    const result = await updateArticle(articleId, { content: newContent });
    
    // Ensure accurate metadata
    const accurateResult = await ensureAccurateMetadata(result, articleId);
    
    logger.info('Content replaced successfully', { 
      articleId,
      replacementCount,
      oldLength: currentArticle.content.length,
      newLength: newContent.length,
      contentLength: accurateResult.contentLength
    });
    
    return accurateResult;
  } catch (error) {
    logger.error('Failed to replace content', {
      operation: 'replaceInContent',
      articleId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'replaceInContent');
    }
    
    throw error;
  }
}

/**
 * Get child articles of a parent article
 * 
 * Fetches direct child articles (sub-articles) of the specified parent article.
 * Uses minimal field selection (id, idReadable, summary, hasChildren) for optimal performance.
 * Supports pagination for articles with many children.
 * 
 * @param articleId - The ID of the parent article (e.g., "NP-A-1" or "226-0")
 * @param skip - Number of child articles to skip for pagination (default: 0)
 * @param top - Maximum number of child articles to return (default: 50)
 * @returns Promise resolving to array of child articles with minimal fields
 * @throws {MCPError} If the article ID is invalid or the article doesn't exist
 * 
 * @example
 * // Get first 50 child articles
 * const children = await getChildArticles("NP-A-1");
 * 
 * @example
 * // Get next page of children (pagination)
 * const moreChildren = await getChildArticles("NP-A-1", 50, 50);
 * 
 * @example
 * // Returns empty array for articles with no children
 * const noChildren = await getChildArticles("NP-A-5"); // []
 */
export async function getChildArticles(
  articleId: string,
  skip: number = 0,
  top: number = 50
): Promise<YouTrackArticle[]> {
  try {
    logger.debug('Getting child articles', { articleId, skip, top });
    
    // Use minimal field selection for performance
    const fields = 'id,idReadable,summary,hasChildren';
    const children = await client().request(
      `/api/articles/${encodeURIComponent(articleId)}/childArticles?fields=${fields}&$skip=${skip}&$top=${top}`
    );
    
    logger.info('Child articles retrieved successfully', { 
      articleId, 
      count: children.length,
      skip,
      top
    });
    
    return children.map((article: any) => client().transformArticle(article));
  } catch (error) {
    logger.error('Failed to get child articles', {
      operation: 'getChildArticles',
      articleId,
      skip,
      top,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'getChildArticles');
    }
    
    throw error;
  }
}

/**
 * Get parent article of a child article
 * 
 * Retrieves the parent article of the specified child article.
 * Uses minimal field selection (id, idReadable, summary) for optimal performance.
 * Returns null for top-level articles that have no parent.
 * 
 * @param articleId - The ID of the child article (e.g., "NP-A-5" or "226-5")
 * @returns Promise resolving to parent article with minimal fields, or null if article is top-level
 * @throws {MCPError} If the article ID is invalid or the article doesn't exist
 * 
 * @example
 * // Get parent of a child article
 * const parent = await getParentArticle("NP-A-5");
 * // Returns: { id: "226-1", idReadable: "NP-A-1", summary: "API Documentation" }
 * 
 * @example
 * // Returns null for top-level articles
 * const noParent = await getParentArticle("NP-A-1"); // null
 */
export async function getParentArticle(
  articleId: string
): Promise<YouTrackArticle | null> {
  try {
    logger.debug('Getting parent article', { articleId });
    
    // Use minimal field selection for performance
    const fields = 'id,idReadable,summary';
    const parent = await client().request(
      `/api/articles/${encodeURIComponent(articleId)}/parentArticle?fields=${fields}`
    );
    
    // Return null if no parent exists (top-level article)
    if (!parent || parent === null) {
      logger.info('Article has no parent (top-level)', { articleId });
      return null;
    }
    
    logger.info('Parent article retrieved successfully', { 
      articleId,
      parentId: parent.idReadable
    });
    
    return client().transformArticle(parent);
  } catch (error) {
    logger.error('Failed to get parent article', {
      operation: 'getParentArticle',
      articleId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'getParentArticle');
    }
    
    throw error;
  }
}

/**
 * Detect circular reference in article hierarchy
 * 
 * Traverses the parent chain to check if setting a parent would create a circular reference.
 * A circular reference occurs when an article would become its own ancestor, creating an
 * infinite loop in the hierarchy (e.g., A → B → C → A).
 * 
 * This function checks two conditions:
 * 1. Self-reference: Article cannot be its own parent
 * 2. Circular chain: Article cannot be set as parent if it's already a descendant
 * 
 * @param childArticleId - The ID of the article that would become a child
 * @param parentArticleId - The ID of the article that would become the parent
 * @returns Promise resolving to true if circular reference detected, false otherwise
 * 
 * @example
 * // Detect self-reference
 * const isSelfRef = await detectCircularReference("NP-A-1", "NP-A-1"); // true
 * 
 * @example
 * // Detect circular chain: A-1 → A-2 → A-3, attempting A-3 → A-1
 * const isCircular = await detectCircularReference("NP-A-3", "NP-A-1"); // true
 * 
 * @example
 * // Valid parent-child relationship
 * const isValid = await detectCircularReference("NP-A-5", "NP-A-1"); // false
 * 
 * @internal This is a helper function used by setParentArticle
 */
async function detectCircularReference(
  childArticleId: string,
  parentArticleId: string
): Promise<boolean> {
  try {
    logger.debug('Detecting circular reference', { childArticleId, parentArticleId });
    
    // Check if article would become its own parent
    if (childArticleId === parentArticleId) {
      logger.warn('Self-reference detected', { childArticleId, parentArticleId });
      return true;
    }
    
    // Traverse parent chain to detect circular reference
    const visited = new Set<string>();
    let currentId: string | null = parentArticleId;
    
    while (currentId) {
      // Check if we've reached the child article (circular reference)
      if (currentId === childArticleId) {
        logger.warn('Circular reference detected', { 
          childArticleId, 
          parentArticleId,
          visitedPath: Array.from(visited)
        });
        return true;
      }
      
      // Check if we've already visited this article (loop in existing hierarchy)
      if (visited.has(currentId)) {
        logger.debug('Already visited article, no circular reference', { currentId });
        return false;
      }
      
      visited.add(currentId);
      
      // Get parent of current article
      const article = await getArticle(currentId);
      currentId = article.parentArticle?.id || null;
    }
    
    logger.debug('No circular reference detected', { childArticleId, parentArticleId });
    return false;
  } catch (error) {
    logger.error('Error detecting circular reference', {
      operation: 'detectCircularReference',
      childArticleId,
      parentArticleId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // If we can't verify, assume no circular reference to avoid blocking valid operations
    return false;
  }
}

/**
 * Set parent article (link child to parent)
 * 
 * Establishes or changes a parent-child relationship between two existing articles.
 * If the child article already has a parent, it will be moved to the new parent.
 * Automatically detects and prevents circular references before making the change.
 * 
 * @param childArticleId - The ID of the article to set as child (e.g., "NP-A-5")
 * @param parentArticleId - The ID of the article to set as parent (e.g., "NP-A-1")
 * @returns Promise resolving to the updated child article with new parent relationship
 * @throws {MCPError} If circular reference detected, parent not found, or child not found
 * 
 * @example
 * // Link existing article as child of another
 * const updated = await setParentArticle("NP-A-5", "NP-A-1");
 * // NP-A-5 is now a child of NP-A-1
 * 
 * @example
 * // Move article from one parent to another
 * await setParentArticle("NP-A-5", "NP-A-1"); // First parent
 * await setParentArticle("NP-A-5", "NP-A-3"); // Move to new parent
 * 
 * @example
 * // Error: Circular reference
 * await setParentArticle("NP-A-1", "NP-A-1"); // Self-reference
 * // Throws: "Cannot set parent: would create circular reference"
 * 
 * @example
 * // Error: Circular chain
 * // Current: A-1 → A-2 → A-3
 * await setParentArticle("NP-A-1", "NP-A-3");
 * // Throws: "Cannot set parent: would create circular reference"
 */
export async function setParentArticle(
  childArticleId: string,
  parentArticleId: string
): Promise<YouTrackArticle> {
  try {
    logger.debug('Setting parent article', { childArticleId, parentArticleId });
    
    // Check for circular reference before making API request
    const isCircular = await detectCircularReference(childArticleId, parentArticleId);
    if (isCircular) {
      throw new MCPError(
        `Cannot set parent: would create circular reference`,
        ErrorType.PARAMETER_ERROR,
        {
          code: "CIRCULAR_REFERENCE",
          details: { childArticleId, parentArticleId },
          suggestions: [
            "Choose a different parent article",
            "Remove the existing parent-child relationship first"
          ]
        }
      );
    }
    
    // Resolve readable ID → internal numeric ID (required by the parentArticle endpoint)
    const parentArticle = await getArticle(parentArticleId);
    const resolvedParentId = parentArticle.id;

    // Set parent via POST request
    const body = { id: resolvedParentId };
    const fields = client().getStandardFields('article', false);
    const article = await client().request(
      `/api/articles/${encodeURIComponent(childArticleId)}/parentArticle?fields=${fields}`,
      { method: "POST", body }
    );
    
    logger.info('Parent article set successfully', { 
      childArticleId, 
      parentArticleId 
    });
    
    return client().transformArticle(article);
  } catch (error) {
    logger.error('Failed to set parent article', {
      operation: 'setParentArticle',
      childArticleId,
      parentArticleId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'setParentArticle');
    }
    
    throw error;
  }
}

/**
 * Remove parent article (make article top-level)
 * 
 * Removes the parent relationship from an article, making it a top-level article.
 * The article's child articles (if any) are preserved and remain as children.
 * This operation is useful for reorganizing documentation structure or promoting
 * a sub-article to a main article.
 * 
 * @param childArticleId - The ID of the article to unlink from its parent (e.g., "NP-A-5")
 * @returns Promise resolving to the updated article (now top-level with no parent)
 * @throws {MCPError} If the article ID is invalid or the article doesn't exist
 * 
 * @example
 * // Remove parent to make article top-level
 * const updated = await removeParentArticle("NP-A-5");
 * // NP-A-5 is now a top-level article (parentArticle is null)
 * 
 * @example
 * // Article with children remains parent after unlinking
 * // Before: A-1 → A-2 → A-3
 * await removeParentArticle("NP-A-2");
 * // After: A-1, A-2 → A-3 (A-2 is now top-level but still parent of A-3)
 * 
 * @example
 * // Safe to call on already top-level articles
 * await removeParentArticle("NP-A-1"); // No error, already top-level
 */
export async function removeParentArticle(
  childArticleId: string
): Promise<YouTrackArticle> {
  try {
    logger.debug('Removing parent article', { childArticleId });
    
    // Remove parent via DELETE request
    const fields = client().getStandardFields('article', false);
    const article = await client().request(
      `/api/articles/${encodeURIComponent(childArticleId)}/parentArticle?fields=${fields}`,
      { method: "DELETE" }
    );
    
    logger.info('Parent article removed successfully', { childArticleId });
    
    return client().transformArticle(article);
  } catch (error) {
    logger.error('Failed to remove parent article', {
      operation: 'removeParentArticle',
      childArticleId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'removeParentArticle');
    }
    
    throw error;
  }
}
