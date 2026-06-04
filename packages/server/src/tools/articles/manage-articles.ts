/**
 * manageArticles — consolidated knowledge-base article tool.
 *
 * Actions: listTags · list · get · create · update · appendContent ·
 *          prependContent · replaceInContent · getChildren · getParent ·
 *          delete · setParent · removeParent
 *
 * Each action is implemented as a class in ./actions/. This file owns only
 * the MCP parameter schema and the single-line dispatch table.
 */

import { registerTool } from "../registry.js";
import { LIMITS, VALIDATION } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { ListTagsAction } from "./actions/list-tags-action.js";
import { ListArticlesAction } from "./actions/list-articles-action.js";
import { GetArticleAction } from "./actions/get-article-action.js";
import { CreateArticleAction } from "./actions/create-article-action.js";
import { UpdateArticleAction } from "./actions/update-article-action.js";
import { AppendContentAction, PrependContentAction, ReplaceInContentAction } from "./actions/content-actions.js";
import { GetChildrenAction, GetParentAction, DeleteArticleAction, SetParentAction, RemoveParentAction } from "./actions/hierarchy-actions.js";

// ── Dispatch table ─────────────────────────────────────────────────────────

const ACTION_HANDLERS = {
  listTags:         new ListTagsAction(),
  list:             new ListArticlesAction(),
  get:              new GetArticleAction(),
  create:           new CreateArticleAction(),
  update:           new UpdateArticleAction(),
  appendContent:    new AppendContentAction(),
  prependContent:   new PrependContentAction(),
  replaceInContent: new ReplaceInContentAction(),
  getChildren:      new GetChildrenAction(),
  getParent:        new GetParentAction(),
  delete:           new DeleteArticleAction(),
  setParent:        new SetParentAction(),
  removeParent:     new RemoveParentAction(),
} as const;

type ArticleAction = keyof typeof ACTION_HANDLERS;

// ── Tool registration ──────────────────────────────────────────────────────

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
  async (rawArgs) => {
    const args = rawArgs as { action: ArticleAction } & Record<string, unknown>;
    const handler = ACTION_HANDLERS[args.action];

    if (!handler) {
      const validActions = Object.keys(ACTION_HANDLERS);
      throw new MCPError(`Invalid action: ${args.action}. Must be one of: ${validActions.join(", ")}`, ErrorType.PARAMETER_ERROR, {
        code: "INVALID_ACTION",
        details: { validActions },
      });
    }

    return handler.execute(args as any);
  },
  {
    title: "Manage YouTrack Articles",
    annotations: { readOnlyHint: false }
  }
);
