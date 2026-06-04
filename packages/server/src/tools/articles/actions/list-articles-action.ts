import { getRepositoryContainer } from "../../../ports/container.js";
import { LIMITS } from "../../../config/index.js";
import { YouTrackArticle } from "../../../youtrack/types.js";

export interface ListArticlesArgs {
  skip?: number;
  top?: number;
}

export class ListArticlesAction {
  async execute(args: ListArticlesArgs): Promise<{
    articles: YouTrackArticle[];
    returned: number;
    hasMore: boolean;
    pagination: { skip: number; top: number; returned: number; nextSkip: number };
    note: string;
  }> {
    const { skip, top } = args;
    const requestedTop = top ?? LIMITS.DEFAULT_ARTICLE_LIMIT;

    // Fetch one extra to detect whether more pages exist without a second request
    const articleList = await getRepositoryContainer().articles.list({ skip, top: requestedTop + 1 });
    const hasMore = articleList.length > requestedTop;
    const page = hasMore ? articleList.slice(0, requestedTop) : articleList;
    const effectiveSkip = skip ?? 0;

    return {
      articles: page,
      returned: page.length,
      hasMore,
      pagination: { skip: effectiveSkip, top: requestedTop, returned: page.length, nextSkip: effectiveSkip + page.length },
      note: "Article content is excluded from list results for performance. Use 'get' action with articleId to retrieve full article content.",
    };
  }
}
