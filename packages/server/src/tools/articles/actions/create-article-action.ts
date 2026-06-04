import { getRepositoryContainer } from "../../../ports/container.js";
import { MCPError, ErrorType } from "../../../error-handling.js";

export interface CreateArticleArgs {
  projectKey?: string;
  summary?: string;
  content?: string;
  tags?: string[];
  parentArticleId?: string;
}

export class CreateArticleAction {
  async execute(args: CreateArticleArgs): Promise<unknown> {
    const { projectKey, summary, content, tags, parentArticleId } = args;
    if (!projectKey || !summary) throw new MCPError("projectKey and summary are required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_REQUIRED_FIELDS" });

    const article = await getRepositoryContainer().articles.create({ projectKey, summary, content, tags, parentArticleId });
    return {
      article,
      success: true,
      message: `Article created successfully: ${article.idReadable}`,
      metadata: { hasContent: article.hasContent, contentLength: article.contentLength },
      note: "Article content is excluded from response to reduce payload size. Use 'get' action with articleId to retrieve full content if needed.",
    };
  }
}
