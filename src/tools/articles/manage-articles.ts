// Manage articles tool with action-based interface

import { registerTool } from "../registry.js";
import * as Articles from "../../youtrack/articles.js";
import { LIMITS, VALIDATION } from "../../config/index.js";

registerTool(
  "manageArticles",
  "Manage YouTrack knowledge base articles with hierarchy support. Actions: 'list' (browse all articles without content), 'get' (read full article content with optional pagination), 'create' (add new article, optionally as child of parent), 'update' (replace entire article content - use only for small articles or complete rewrites, can move article in hierarchy), 'appendContent' (add text to end of article - efficient for large articles), 'prependContent' (add text to beginning of article), 'replaceInContent' (find and replace text in article), 'getChildren' (retrieve child articles of a parent), 'getParent' (retrieve parent article of a child), 'delete' (remove article permanently). Use append/prepend/replace actions for large articles to avoid sending full content. Use parentArticleId parameter to create hierarchical article structures.",
  "articles",
  {
    action: {
      type: "string",
      description: "Action to perform: 'list' (browse articles), 'get' (read article), 'create' (new article), 'update' (replace entire content), 'appendContent' (add to end), 'prependContent' (add to beginning), 'replaceInContent' (find/replace text), 'getChildren' (get child articles), 'getParent' (get parent article), 'delete' (remove article)",
      enum: ["list", "get", "create", "update", "appendContent", "prependContent", "replaceInContent", "getChildren", "getParent", "delete"],
      required: true
    },
    // For 'list' action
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
    // For 'get', 'update', 'appendContent', 'prependContent', 'replaceInContent', and 'delete' actions
    articleId: {
      type: "string",
      description: "Article ID (e.g., 'NP-A-1' or '226-0') - required for 'get', 'update', 'appendContent', 'prependContent', 'replaceInContent', and 'delete' actions",
      required: false
    },
    // For 'get' action - content pagination (optional)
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
    // For 'create' action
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
      description: "Article tags for categorization - optional for 'create' and 'update' actions",
      items: { type: "string" },
      required: false
    },
    // For 'replaceInContent' action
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
    // For hierarchy support - 'create' and 'update' actions
    parentArticleId: {
      type: "string",
      description: "Parent article ID (e.g., 'NP-A-1') to create hierarchical article structures. For 'create': creates article as child of parent. For 'update': moves article to new parent (use null to make top-level). Optional - omit to create/keep as top-level article.",
      required: false
    }
  },
  async ({ action, skip, top, articleId, contentStart, contentLength, projectKey, summary, content, tags, searchText, replaceWith, parentArticleId }) => {
    switch (action) {
      case "list":
        // Browse articles without content - fast discovery
        return Articles.listArticles(skip, top);

      case "get":
        // Read full article content with optional pagination
        if (!articleId) {
          throw new Error("articleId is required for 'get' action");
        }
        
        const paginationOptions = (contentStart !== undefined || contentLength !== undefined)
          ? { contentStart, contentLength }
          : undefined;
        
        return Articles.getArticle(articleId, paginationOptions);

      case "create":
        // Add new article to project
        if (!projectKey || !summary) {
          throw new Error("projectKey and summary are required for 'create' action");
        }
        return Articles.createArticle({
          projectKey,
          summary,
          content,
          tags,
          parentArticleId
        });

      case "update":
        // Replace entire article content - use only for small articles or complete rewrites
        if (!articleId) {
          throw new Error("articleId is required for 'update' action");
        }
        
        const updates: any = {};
        if (summary !== undefined) updates.summary = summary;
        if (content !== undefined) updates.content = content;
        if (tags !== undefined) updates.tags = tags;
        if (parentArticleId !== undefined) updates.parentArticleId = parentArticleId;
        
        if (Object.keys(updates).length === 0) {
          throw new Error("At least one field (summary, content, tags, or parentArticleId) must be provided for 'update' action");
        }
        
        return Articles.updateArticle(articleId, updates);

      case "appendContent":
        // Add content to end of article - efficient for large articles
        if (!articleId) {
          throw new Error("articleId is required for 'appendContent' action");
        }
        if (!content) {
          throw new Error("content is required for 'appendContent' action - provide the text to append");
        }
        return Articles.appendContent(articleId, content);

      case "prependContent":
        // Add content to beginning of article - efficient for large articles
        if (!articleId) {
          throw new Error("articleId is required for 'prependContent' action");
        }
        if (!content) {
          throw new Error("content is required for 'prependContent' action - provide the text to prepend");
        }
        return Articles.prependContent(articleId, content);

      case "replaceInContent":
        // Find and replace text in article - efficient for large articles
        if (!articleId) {
          throw new Error("articleId is required for 'replaceInContent' action");
        }
        if (!searchText || !replaceWith) {
          throw new Error("searchText and replaceWith are required for 'replaceInContent' action");
        }
        return Articles.replaceInContent(articleId, searchText, replaceWith);

      case "getChildren":
        // Get child articles of a parent article
        if (!articleId) {
          throw new Error("articleId is required for 'getChildren' action");
        }
        return Articles.getChildArticles(articleId, skip, top);

      case "getParent":
        // Get parent article of a child article
        if (!articleId) {
          throw new Error("articleId is required for 'getParent' action");
        }
        return Articles.getParentArticle(articleId);

      case "delete":
        // Remove article permanently
        if (!articleId) {
          throw new Error("articleId is required for 'delete' action");
        }
        await Articles.deleteArticle(articleId);
        return { 
          success: true, 
          message: `Article ${articleId} deleted successfully. This operation cannot be undone.` 
        };

      default:
        throw new Error(`Invalid action: ${action}. Must be one of: list, get, create, update, appendContent, prependContent, replaceInContent, getChildren, getParent, delete`);
    }
  },
  {
    title: "Manage YouTrack Articles",
    annotations: { readOnlyHint: false }
  }
);
