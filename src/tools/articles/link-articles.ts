// Link articles tool for managing parent-child relationships

import { registerTool } from "../registry.js";
import * as Articles from "../../youtrack/articles.js";
import { MCPError, ErrorType } from "../../error-handling.js";

registerTool(
  "linkArticles",
  "Manage parent-child relationships between existing YouTrack articles. Use 'setParent' action to link a child article under a parent article (establishing hierarchy), or 'removeParent' action to unlink an article and make it top-level (removing from hierarchy). This tool is for linking existing articles - to create a new article with a parent, use manageArticles 'create' action with parentArticleId parameter instead.",
  "articles",
  {
    action: {
      type: "string",
      description: "Action to perform: 'setParent' (link child article under parent article), 'removeParent' (unlink article to make it top-level)",
      enum: ["setParent", "removeParent"],
      required: true
    },
    childArticleId: {
      type: "string",
      description: "Article ID to set as child (e.g., 'NP-A-5', '226-0'). This article will become a child of the parent article (for setParent) or become top-level (for removeParent).",
      required: true
    },
    parentArticleId: {
      type: "string",
      description: "Article ID to set as parent (e.g., 'NP-A-1', '225-0'). Required for 'setParent' action. The child article will be linked under this parent article. Ignored for 'removeParent' action.",
      required: false
    }
  },
  async ({ action, childArticleId, parentArticleId }) => {
    switch (action) {
      case "setParent":
        // Validate required parameters for setParent
        if (!parentArticleId) {
          throw new MCPError(
            "parentArticleId is required for 'setParent' action",
            ErrorType.PARAMETER_ERROR,
            {
              code: "MISSING_PARENT_ID",
              details: { action, childArticleId },
              suggestions: [
                "Provide parentArticleId parameter to specify which article should be the parent",
                "Use 'removeParent' action if you want to unlink the article instead"
              ]
            }
          );
        }

        // Check for self-reference (child === parent)
        if (childArticleId === parentArticleId) {
          throw new MCPError(
            "Cannot link article to itself as parent",
            ErrorType.PARAMETER_ERROR,
            {
              code: "SELF_REFERENCE",
              details: { childArticleId, parentArticleId },
              suggestions: [
                "Choose a different parent article",
                "An article cannot be its own parent"
              ]
            }
          );
        }

        // Call setParentArticle function (includes circular reference check)
        try {
          const updatedArticle = await Articles.setParentArticle(childArticleId, parentArticleId);
          
          return {
            success: true,
            message: `Article ${childArticleId} is now a child of ${parentArticleId}`,
            article: updatedArticle
          };
        } catch (error) {
          // Re-throw MCP errors with enhanced context
          if (error instanceof MCPError) {
            // Add helpful context for circular reference errors
            if (error.details?.code === "CIRCULAR_REFERENCE") {
              throw new MCPError(
                `Cannot link ${childArticleId} under ${parentArticleId}: would create circular reference in article hierarchy`,
                ErrorType.PARAMETER_ERROR,
                {
                  code: "CIRCULAR_REFERENCE",
                  details: { 
                    childArticleId, 
                    parentArticleId,
                    explanation: "The parent article is already a descendant of the child article"
                  },
                  suggestions: [
                    "Choose a different parent article that is not a descendant of the child",
                    "Remove the existing parent-child relationship first using 'removeParent'",
                    "Reorganize the hierarchy to avoid circular dependencies"
                  ]
                }
              );
            }
            throw error;
          }
          throw error;
        }

      case "removeParent":
        // Call removeParentArticle function
        try {
          const updatedArticle = await Articles.removeParentArticle(childArticleId);
          
          return {
            success: true,
            message: `Article ${childArticleId} is now a top-level article (parent removed)`,
            article: updatedArticle
          };
        } catch (error) {
          // Re-throw with enhanced context
          if (error instanceof MCPError) {
            throw error;
          }
          throw error;
        }

      default:
        throw new MCPError(
          `Invalid action: ${action}`,
          ErrorType.PARAMETER_ERROR,
          {
            code: "INVALID_ACTION",
            details: { action },
            suggestions: [
              "Use 'setParent' to link a child article under a parent",
              "Use 'removeParent' to unlink an article and make it top-level"
            ]
          }
        );
    }
  },
  {
    title: "Link Articles",
    annotations: { readOnlyHint: false }
  }
);
