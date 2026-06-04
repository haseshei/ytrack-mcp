/**
 * Append, prepend, and replace-in-content actions.
 * Grouped in one file because they share the same shape: articleId + content → mutated article.
 */

import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

const NOTE = "Article content is excluded from response to reduce payload size. Use 'get' action with articleId to retrieve full content if needed.";

// ── appendContent ──────────────────────────────────────────────────────────

export interface AppendContentArgs {
  articleId?: string;
  content?: string;
  addWhitespace?: boolean;
}

export class AppendContentAction {
  async execute(args: AppendContentArgs): Promise<unknown> {
    const { articleId, content, addWhitespace = true } = args;
    if (!articleId) throw new MCPError("articleId is required for 'appendContent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
    if (!content)   throw new MCPError("content is required for 'appendContent' action",   ErrorType.PARAMETER_ERROR, { code: "MISSING_CONTENT" });

    const article = await getRepositoryContainer().articles.appendContent(articleId, content, addWhitespace);
    return { article, success: true, message: `Content appended successfully to article: ${article.idReadable}`, metadata: { hasContent: article.hasContent, contentLength: article.contentLength }, note: NOTE };
  }
}

// ── prependContent ─────────────────────────────────────────────────────────

export interface PrependContentArgs {
  articleId?: string;
  content?: string;
  addWhitespace?: boolean;
}

export class PrependContentAction {
  async execute(args: PrependContentArgs): Promise<unknown> {
    const { articleId, content, addWhitespace = true } = args;
    if (!articleId) throw new MCPError("articleId is required for 'prependContent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
    if (!content)   throw new MCPError("content is required for 'prependContent' action",   ErrorType.PARAMETER_ERROR, { code: "MISSING_CONTENT" });

    const article = await getRepositoryContainer().articles.prependContent(articleId, content, addWhitespace);
    return { article, success: true, message: `Content prepended successfully to article: ${article.idReadable}`, metadata: { hasContent: article.hasContent, contentLength: article.contentLength }, note: NOTE };
  }
}

// ── replaceInContent ───────────────────────────────────────────────────────

export interface ReplaceInContentArgs {
  articleId?: string;
  searchText?: string;
  replaceWith?: string;
}

export class ReplaceInContentAction {
  async execute(args: ReplaceInContentArgs): Promise<unknown> {
    const { articleId, searchText, replaceWith } = args;
    if (!articleId)   throw new MCPError("articleId is required for 'replaceInContent' action",  ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
    if (!searchText || !replaceWith) throw new MCPError("searchText and replaceWith are required for 'replaceInContent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_REQUIRED_FIELDS" });

    const article = await getRepositoryContainer().articles.replaceInContent(articleId, searchText, replaceWith);
    return { article, success: true, message: `Content replaced successfully in article: ${article.idReadable}`, metadata: { hasContent: article.hasContent, contentLength: article.contentLength }, note: NOTE };
  }
}
