// Manage articles tool with action-based interface

import { registerTool } from "../registry.js";
import { getRepositoryContainer } from "../../ports/container.js";
import { LIMITS, VALIDATION } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";

registerTool(
  "manageArticles",
  "Manage YouTrack knowledge base articles with hierarchy support. " +
  "IMPORTANT: To use tags, first call action 'listTags' to discover available tag names for the project. " +
  "Actions: " +
  "'listTags' (discover available tags for a project - use this BEFORE creating/updating articles with tags), " +
  "'list' (browse all articles without content), " +
  "'get' (read full article content with optional pagination), " +
  "'create' (add new article, optionally as child of parent, with tags from listTags), " +
  "'update' (replace entire article content - use only for small articles or complete rewrites, can move article in hierarchy or change tags), " +
  "'appendContent' (add text to end of article - efficient for large articles, automatically handles whitespace), " +
  "'prependContent' (add text to beginning of article, automatically handles whitespace), " +
  "'replaceInContent' (find and replace text in article), " +
  "'getChildren' (retrieve child articles of a parent), " +
  "'getParent' (retrieve parent article of a child), " +
  "'delete' (remove article permanently), " +
  "'setParent' (link a child article under a parent article, establishing hierarchy), " +
  "'removeParent' (unlink an article to make it top-level). " +
  "Use append/prepend/replace actions for large articles to avoid sending full content. " +
  "Use parentArticleId parameter to create hierarchical article structures. " +
  "Example workflow: 1) listTags(projectKey='TH') to see available tags, 2) create(projectKey='TH', summary='Guide', tags=['documentation', 'api'])",
  "articles",
  {
    action: {
      type: "string",
      description: "Action to perform: 'listTags' (discover tags), 'list' (browse articles), 'get' (read article), 'create' (new article), 'update' (replace entire content), 'appendContent' (add to end), 'prependContent' (add to beginning), 'replaceInContent' (find/replace text), 'getChildren' (get child articles), 'getParent' (get parent article), 'delete' (remove article), 'setParent' (link child under parent), 'removeParent' (make article top-level)",
      enum: ["listTags", "list", "get", "create", "update", "appendContent", "prependContent", "replaceInContent", "getChildren", "getParent", "delete", "setParent", "removeParent"],
      required: true
    },
    skip: {
      type: "integer",
      description: "Number of articles to skip (pagination)",
      default: 0,
      minimum: 0,
      required: false
    },
    top: {
      type: "integer",
      description: "Maximum number of articles to return",
      default: LIMITS.DEFAULT_ARTICLE_LIMIT,
      minimum: 1,
      maximum: LIMITS.MAX_ARTICLE_LIMIT,
      required: false
    },
    articleId: {
      type: "string",
      description: "Article ID (e.g., 'NP-A-1' or '226-0') - required for 'get', 'update', 'appendContent', 'prependContent', 'replaceInContent', and 'delete' actions",
      required: false
    },
    contentStart: {
      type: "integer",
      description: "Starting character position for reading article content (optional, use with 'get' action). When article content is large (>5000 characters), use this to read content in chunks. Example: contentStart=0 reads from beginning, contentStart=5000 reads from position 5000. Omit to read full content.",
      minimum: 0,
      required: false
    },
    contentLength: {
      type: "integer",
      description: "Number of characters to read from contentStart position (optional, use with 'get' action). Example: contentLength=5000 reads 5000 characters. Use with contentStart to paginate large articles. Omit to read all remaining content from contentStart.",
      minimum: 1,
      maximum: 10000,
      required: false
    },
    projectKey: {
      type: "string",
      description: "Project key (e.g., 'TH') - required for 'create' action",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: false
    },
    summary: {
      type: "string",
      description: "Article title - required for 'create' action, optional for 'update'",
      minLength: 1,
      maxLength: VALIDATION.MAX_ARTICLE_SUMMARY_LENGTH,
      required: false
    },
    content: {
      type: "string",
      description: "Article body text (supports markdown). For 'create': optional new article content. For 'update': optional COMPLETE replacement content (use only for small articles or full rewrites). For 'appendContent': text to add at end. For 'prependContent': text to add at beginning. Omit for 'update' to change only title/tags.",
      maxLength: VALIDATION.MAX_ARTICLE_CONTENT_LENGTH,
      required: false
    },
    tags: {
      type: "array",
      description: "Article tags for categorization - optional for 'create' and 'update' actions. IMPORTANT: Use 'listTags' action first to discover available tag names for the project. Tag names must match exactly (case-sensitive). Example: First call listTags(projectKey='TH') to see ['documentation', 'api', 'tutorial'], then use tags=['documentation', 'api'] when creating article.",
      items: { type: "string" },
      required: false
    },
    searchText: {
      type: "string",
      description: "Text to search for in article content (required for 'replaceInContent' action). Exact text match.",
      required: false
    },
    replaceWith: {
      type: "string",
      description: "Replacement text (required for 'replaceInContent' action). Replaces all occurrences of searchText.",
      required: false
    },
    parentArticleId: {
      type: "string",
      description: "Parent article ID (e.g., 'NP-A-1') to create hierarchical article structures. For 'create': creates article as child of parent. For 'update': moves article to new parent (use null to make top-level). For 'setParent': the parent to link to (required). Optional - omit to create/keep as top-level article.",
      required: false
    },
    childArticleId: {
      type: "string",
      description: "Article ID to act on as the child. Required for 'setParent' (article to link under parent) and 'removeParent' (article to make top-level).",
      required: false
    },
    addWhitespace: {
      type: "boolean",
      description: "Whether to automatically add whitespace between content sections for proper markdown formatting (default: true). When true, appendContent and prependContent will add two newlines between sections if neither has trailing/leading newlines. Set to false for manual whitespace control.",
      default: true,
      required: false
    }
  },
  async ({ action, skip, top, articleId, contentStart, contentLength, projectKey, summary, content, tags, searchText, replaceWith, parentArticleId, childArticleId, addWhitespace }) => {
    const articles = getRepositoryContainer().articles;

    switch (action) {
      case "listTags":
        if (!projectKey) throw new MCPError("projectKey is required for 'listTags' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT_KEY" });
        return articles.listProjectTags(projectKey);

      case "list": {
        const requestedTop = top ?? LIMITS.DEFAULT_ARTICLE_LIMIT;
        const articleList = await articles.list({ skip, top: requestedTop + 1 });
        const hasMore = articleList.length > requestedTop;
        const page = hasMore ? articleList.slice(0, requestedTop) : articleList;
        return {
          articles: page,
          returned: page.length,
          hasMore,
          pagination: { skip: skip ?? 0, top: requestedTop, returned: page.length, nextSkip: (skip ?? 0) + page.length },
          note: "Article content is excluded from list results for performance. Use 'get' action with articleId to retrieve full article content.",
        };
      }

      case "get": {
        if (!articleId) throw new MCPError("articleId is required for 'get' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });

        const article = await articles.get(articleId);

        // Apply content pagination client-side (network payload is the same regardless)
        if (contentStart !== undefined || contentLength !== undefined) {
          const start = contentStart || 0;
          const fullContent = article.content || '';
          const length = contentLength || fullContent.length;
          return {
            ...article,
            content: fullContent.substring(start, start + length),
            contentPagination: {
              totalLength: fullContent.length,
              start,
              end: Math.min(start + length, fullContent.length),
              hasMore: (start + length) < fullContent.length
            }
          };
        }

        return article;
      }

      case "create": {
        if (!projectKey || !summary) throw new MCPError("projectKey and summary are required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_REQUIRED_FIELDS" });
        const createdArticle = await articles.create({ projectKey, summary, content, tags, parentArticleId });
        return {
          article: createdArticle,
          success: true,
          message: `Article created successfully: ${createdArticle.idReadable}`,
          metadata: { hasContent: createdArticle.hasContent, contentLength: createdArticle.contentLength },
          note: "Article content is excluded from response to reduce payload size. Use 'get' action with articleId to retrieve full content if needed."
        };
      }

      case "update": {
        if (!articleId) throw new MCPError("articleId is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
        const updates: any = {};
        if (summary !== undefined) updates.summary = summary;
        if (content !== undefined) updates.content = content;
        if (tags !== undefined) updates.tags = tags;
        if (parentArticleId !== undefined) updates.parentArticleId = parentArticleId;
        if (Object.keys(updates).length === 0) throw new MCPError("At least one field (summary, content, tags, or parentArticleId) must be provided for 'update' action", ErrorType.PARAMETER_ERROR, { code: "NO_FIELDS_TO_UPDATE" });
        const updatedArticle = await articles.update(articleId, updates);
        return {
          article: updatedArticle,
          success: true,
          message: `Article updated successfully: ${updatedArticle.idReadable}`,
          metadata: { hasContent: updatedArticle.hasContent, contentLength: updatedArticle.contentLength },
          note: "Article content is excluded from response to reduce payload size. Use 'get' action with articleId to retrieve full content if needed."
        };
      }

      case "appendContent": {
        if (!articleId) throw new MCPError("articleId is required for 'appendContent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
        if (!content) throw new MCPError("content is required for 'appendContent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_CONTENT" });
        const appendedArticle = await articles.appendContent(articleId, content, addWhitespace ?? true);
        return {
          article: appendedArticle,
          success: true,
          message: `Content appended successfully to article: ${appendedArticle.idReadable}`,
          metadata: { hasContent: appendedArticle.hasContent, contentLength: appendedArticle.contentLength },
          note: "Article content is excluded from response to reduce payload size. Use 'get' action with articleId to retrieve full content if needed."
        };
      }

      case "prependContent": {
        if (!articleId) throw new MCPError("articleId is required for 'prependContent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
        if (!content) throw new MCPError("content is required for 'prependContent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_CONTENT" });
        const prependedArticle = await articles.prependContent(articleId, content, addWhitespace ?? true);
        return {
          article: prependedArticle,
          success: true,
          message: `Content prepended successfully to article: ${prependedArticle.idReadable}`,
          metadata: { hasContent: prependedArticle.hasContent, contentLength: prependedArticle.contentLength },
          note: "Article content is excluded from response to reduce payload size. Use 'get' action with articleId to retrieve full content if needed."
        };
      }

      case "replaceInContent": {
        if (!articleId) throw new MCPError("articleId is required for 'replaceInContent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
        if (!searchText || !replaceWith) throw new MCPError("searchText and replaceWith are required for 'replaceInContent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_REQUIRED_FIELDS" });
        const replacedArticle = await articles.replaceInContent(articleId, searchText, replaceWith);
        return {
          article: replacedArticle,
          success: true,
          message: `Content replaced successfully in article: ${replacedArticle.idReadable}`,
          metadata: { hasContent: replacedArticle.hasContent, contentLength: replacedArticle.contentLength },
          note: "Article content is excluded from response to reduce payload size. Use 'get' action with articleId to retrieve full content if needed."
        };
      }

      case "getChildren":
        if (!articleId) throw new MCPError("articleId is required for 'getChildren' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
        return articles.getChildren(articleId);

      case "getParent":
        if (!articleId) throw new MCPError("articleId is required for 'getParent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
        return articles.getParent(articleId);

      case "delete":
        if (!articleId) throw new MCPError("articleId is required for 'delete' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
        await articles.delete(articleId);
        return { success: true, message: `Article ${articleId} deleted successfully. This operation cannot be undone.` };

      case "setParent": {
        if (!childArticleId) throw new MCPError("childArticleId is required for 'setParent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_CHILD_ID", suggestions: ["Provide childArticleId parameter to specify which article should be the child"] });
        if (!parentArticleId) throw new MCPError("parentArticleId is required for 'setParent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PARENT_ID", suggestions: ["Provide parentArticleId parameter to specify which article should be the parent", "Use 'removeParent' action if you want to unlink the article instead"] });

        if (childArticleId === parentArticleId) {
          throw new MCPError("Cannot link article to itself as parent", ErrorType.PARAMETER_ERROR, {
            code: "SELF_REFERENCE",
            details: { childArticleId, parentArticleId },
            suggestions: ["Choose a different parent article", "An article cannot be its own parent"]
          });
        }

        try {
          const updatedArticle = await articles.setParent(childArticleId, parentArticleId);
          return { success: true, message: `Article ${childArticleId} is now a child of ${parentArticleId}`, article: updatedArticle };
        } catch (error) {
          if (error instanceof MCPError) {
            if (error.details?.code === "CIRCULAR_REFERENCE") {
              throw new MCPError(
                `Cannot link ${childArticleId} under ${parentArticleId}: would create circular reference in article hierarchy`,
                ErrorType.PARAMETER_ERROR,
                { code: "CIRCULAR_REFERENCE", details: { childArticleId, parentArticleId }, suggestions: ["Choose a different parent article that is not a descendant of the child", "Remove the existing parent-child relationship first using 'removeParent'"] }
              );
            }
            throw error;
          }
          throw error;
        }
      }

      case "removeParent": {
        if (!childArticleId) throw new MCPError("childArticleId is required for 'removeParent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_CHILD_ID", suggestions: ["Provide childArticleId parameter to specify which article should be made top-level"] });
        const updatedArticle = await articles.removeParent(childArticleId);
        return { success: true, message: `Article ${childArticleId} is now a top-level article (parent removed)`, article: updatedArticle };
      }

      default:
        throw new MCPError(`Invalid action: ${action}. Must be one of: listTags, list, get, create, update, appendContent, prependContent, replaceInContent, getChildren, getParent, delete, setParent, removeParent`, ErrorType.PARAMETER_ERROR, { code: "INVALID_ACTION" });
    }
  },
  {
    title: "Manage YouTrack Articles",
    annotations: { readOnlyHint: false }
  }
);
