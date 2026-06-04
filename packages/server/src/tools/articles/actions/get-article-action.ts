import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface GetArticleArgs {
  articleId: string;
  contentStart?: number;
  contentLength?: number;
}

export class GetArticleAction {
  async execute(args: GetArticleArgs): Promise<unknown> {
    const { articleId, contentStart, contentLength } = args;
    if (!articleId) throw new MCPError("articleId is required for 'get' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ARTICLE_ID" });

    const article = await getRepositoryContainer().articles.get(articleId);

    if (contentStart !== undefined || contentLength !== undefined) {
      const start = contentStart ?? 0;
      const fullContent = article.content ?? "";
      const length = contentLength ?? fullContent.length;
      return {
        ...article,
        content: fullContent.substring(start, start + length),
        contentPagination: {
          totalLength: fullContent.length,
          start,
          end: Math.min(start + length, fullContent.length),
          hasMore: (start + length) < fullContent.length,
        },
      };
    }

    return article;
  }
}
