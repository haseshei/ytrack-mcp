/**
 * getChildren, getParent, setParent, removeParent — grouped because they all
 * operate on the article hierarchy and share the same port interface.
 */

import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

// ── getChildren ────────────────────────────────────────────────────────────

export class GetChildrenAction {
  async execute(args: { articleId?: string }): Promise<unknown> {
    if (!args.articleId) throw new MCPError("articleId is required for 'getChildren' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
    return getRepositoryContainer().articles.getChildren(args.articleId);
  }
}

// ── getParent ──────────────────────────────────────────────────────────────

export class GetParentAction {
  async execute(args: { articleId?: string }): Promise<unknown> {
    if (!args.articleId) throw new MCPError("articleId is required for 'getParent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
    return getRepositoryContainer().articles.getParent(args.articleId);
  }
}

// ── delete ─────────────────────────────────────────────────────────────────

export class DeleteArticleAction {
  async execute(args: { articleId?: string }): Promise<{ success: boolean; message: string }> {
    if (!args.articleId) throw new MCPError("articleId is required for 'delete' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });
    await getRepositoryContainer().articles.delete(args.articleId);
    return { success: true, message: `Article ${args.articleId} deleted successfully. This operation cannot be undone.` };
  }
}

// ── setParent ──────────────────────────────────────────────────────────────

export class SetParentAction {
  async execute(args: { childArticleId?: string; parentArticleId?: string }): Promise<unknown> {
    const { childArticleId, parentArticleId } = args;
    if (!childArticleId)  throw new MCPError("childArticleId is required for 'setParent' action",  ErrorType.PARAMETER_ERROR, { code: "MISSING_CHILD_ID",  suggestions: ["Provide childArticleId parameter to specify which article should be the child"] });
    if (!parentArticleId) throw new MCPError("parentArticleId is required for 'setParent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PARENT_ID", suggestions: ["Provide parentArticleId parameter to specify which article should be the parent", "Use 'removeParent' action if you want to unlink the article instead"] });

    if (childArticleId === parentArticleId) {
      throw new MCPError("Cannot link article to itself as parent", ErrorType.PARAMETER_ERROR, {
        code: "SELF_REFERENCE",
        details: { childArticleId, parentArticleId },
        suggestions: ["Choose a different parent article", "An article cannot be its own parent"],
      });
    }

    try {
      const article = await getRepositoryContainer().articles.setParent(childArticleId, parentArticleId);
      return { success: true, message: `Article ${childArticleId} is now a child of ${parentArticleId}`, article };
    } catch (error) {
      if (error instanceof MCPError && error.details?.code === "CIRCULAR_REFERENCE") {
        throw new MCPError(
          `Cannot link ${childArticleId} under ${parentArticleId}: would create circular reference in article hierarchy`,
          ErrorType.PARAMETER_ERROR,
          { code: "CIRCULAR_REFERENCE", details: { childArticleId, parentArticleId }, suggestions: ["Choose a different parent article that is not a descendant of the child", "Remove the existing parent-child relationship first using 'removeParent'"] }
        );
      }
      throw error;
    }
  }
}

// ── removeParent ───────────────────────────────────────────────────────────

export class RemoveParentAction {
  async execute(args: { childArticleId?: string }): Promise<unknown> {
    if (!args.childArticleId) throw new MCPError("childArticleId is required for 'removeParent' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_CHILD_ID", suggestions: ["Provide childArticleId parameter to specify which article should be made top-level"] });
    const article = await getRepositoryContainer().articles.removeParent(args.childArticleId);
    return { success: true, message: `Article ${args.childArticleId} is now a top-level article (parent removed)`, article };
  }
}
