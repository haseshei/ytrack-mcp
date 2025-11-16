// Article management operations

import { getYouTrackClient } from "./client.js";
import { YouTrackArticle, ArticleCreateInput, ArticleUpdateInput } from "./types.js";
import { LIMITS } from "../config/index.js";
import { MCPError, ErrorType, YouTrackErrorHandler } from "../error-handling.js";
import { createLogger, LogLevel } from "../logging/logger.js";
import { findProjectByKeyCached } from "./metadata-cache-integration.js";

const client = () => getYouTrackClient();
const logger = createLogger('YouTrackArticles', LogLevel.INFO);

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
      hasContent: !!input.content 
    });
    
    // Resolve project ID from key using cache
    const projectId = await findProjectByKeyCached(input.projectKey);
    
    // Build request body
    const body: any = {
      project: { id: projectId },
      summary: input.summary
    };
    
    if (input.content) body.content = input.content;
    if (input.visibility) body.visibility = input.visibility;
    if (input.tags && input.tags.length > 0) {
      body.tags = input.tags.map(name => ({ name }));
    }
    
    // Exclude content from response to reduce payload
    const responseFields = client().getStandardFields('article', false);
    const article = await client().request(
      `/api/articles?fields=${responseFields}`,
      { method: "POST", body }
    );
    
    logger.info('Article created successfully', { 
      projectKey: input.projectKey, 
      articleId: article.idReadable 
    });
    
    return client().transformArticle(article);
  } catch (error) {
    logger.error('Failed to create article', {
      operation: 'createArticle',
      projectKey: input.projectKey,
      summary: input.summary,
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
    
    // Build request body with only provided fields
    const body: any = {};
    
    if (updates.summary !== undefined) body.summary = updates.summary;
    if (updates.content !== undefined) body.content = updates.content;
    if (updates.visibility !== undefined) body.visibility = updates.visibility;
    if (updates.tags !== undefined) {
      body.tags = updates.tags.map(name => ({ name }));
    }
    
    // Exclude content from response to reduce payload
    const responseFields = client().getStandardFields('article', false);
    const article = await client().request(
      `/api/articles/${encodeURIComponent(articleId)}?fields=${responseFields}`,
      { method: "POST", body }
    );
    
    logger.info('Article updated successfully', { articleId });
    
    return client().transformArticle(article);
  } catch (error) {
    logger.error('Failed to update article', {
      operation: 'updateArticle',
      articleId,
      updateFields: Object.keys(updates),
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
 */
export async function appendContent(
  articleId: string,
  contentToAppend: string
): Promise<YouTrackArticle> {
  try {
    logger.debug('Appending content to article', { 
      articleId, 
      appendLength: contentToAppend.length 
    });
    
    // Get current article content
    const currentArticle = await getArticle(articleId);
    
    // Append new content
    const newContent = (currentArticle.content || '') + contentToAppend;
    
    // Update with combined content
    const result = await updateArticle(articleId, { content: newContent });
    
    logger.info('Content appended successfully', { 
      articleId,
      oldLength: currentArticle.content?.length || 0,
      newLength: newContent.length
    });
    
    return result;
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
 */
export async function prependContent(
  articleId: string,
  contentToPrepend: string
): Promise<YouTrackArticle> {
  try {
    logger.debug('Prepending content to article', { 
      articleId, 
      prependLength: contentToPrepend.length 
    });
    
    // Get current article content
    const currentArticle = await getArticle(articleId);
    
    // Prepend new content
    const newContent = contentToPrepend + (currentArticle.content || '');
    
    // Update with combined content
    const result = await updateArticle(articleId, { content: newContent });
    
    logger.info('Content prepended successfully', { 
      articleId,
      oldLength: currentArticle.content?.length || 0,
      newLength: newContent.length
    });
    
    return result;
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
    
    logger.info('Content replaced successfully', { 
      articleId,
      replacementCount,
      oldLength: currentArticle.content.length,
      newLength: newContent.length
    });
    
    return result;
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
