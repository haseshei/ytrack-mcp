import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface UpdateArticleArgs {
  articleId?: string;
  summary?: string;
  content?: string;
  tags?: string[];
  parentArticleId?: string;
}

export class UpdateArticleAction {
  async execute(args: UpdateArticleArgs): Promise<unknown> {
    const { articleId, summary, content, tags, parentArticleId } = args;
    if (!articleId) throw new MCPError("articleId is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });

    const updates: Record<string, unknown> = {};
    if (summary !== undefined)         updates.summary = summary;
    if (content !== undefined)         updates.content = content;
    if (tags !== undefined)            updates.tags = tags;
    if (parentArticleId !== undefined) updates.parentArticleId = parentArticleId;

    if (Object.keys(updates).length === 0) {
      throw new MCPError("At least one field (summary, content, tags, or parentArticleId) must be provided for 'update' action", ErrorType.PARAMETER_ERROR, { code: "NO_FIELDS_TO_UPDATE" });
    }

    const article = await getRepositoryContainer().articles.update(articleId, updates);
    return {
      article,
      success: true,
      message: `Article updated successfully: ${article.idReadable}`,
      metadata: { hasContent: article.hasContent, contentLength: article.contentLength },
      note: "Article content is excluded from response to reduce payload size. Use 'get' action with articleId to retrieve full content if needed.",
    };
  }
}
