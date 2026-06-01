/**
 * YouTrack HTTP adapter for IArticleRepository.
 *
 * Delegates to the existing module-level functions in src/youtrack/articles.ts.
 */

import {
  IArticleRepository,
  ArticleListOptions,
} from "../../ports/article-repository.js";
import {
  YouTrackArticle,
  YouTrackTag,
  ArticleCreateInput,
  ArticleUpdateInput,
} from "../../youtrack/types.js";
import {
  listArticles,
  getArticle,
  createArticle,
  updateArticle,
  deleteArticle,
  appendContent,
  prependContent,
  replaceInContent,
  getChildArticles,
  getParentArticle,
  setParentArticle,
  removeParentArticle,
  listProjectTags,
} from "../../youtrack/articles.js";

export class YouTrackArticleRepository implements IArticleRepository {
  // ── Core CRUD ────────────────────────────────────────────────────────────

  async list(options?: ArticleListOptions): Promise<YouTrackArticle[]> {
    return listArticles(options?.skip, options?.top);
  }

  async get(articleId: string): Promise<YouTrackArticle> {
    return getArticle(articleId);
  }

  async create(input: ArticleCreateInput): Promise<YouTrackArticle> {
    return createArticle(input);
  }

  async update(
    articleId: string,
    input: ArticleUpdateInput
  ): Promise<YouTrackArticle> {
    return updateArticle(articleId, input);
  }

  async delete(articleId: string): Promise<void> {
    return deleteArticle(articleId);
  }

  // ── Content manipulation ─────────────────────────────────────────────────

  async appendContent(
    articleId: string,
    content: string,
    addWhitespace: boolean = true
  ): Promise<YouTrackArticle> {
    return appendContent(articleId, content, addWhitespace);
  }

  async prependContent(
    articleId: string,
    content: string,
    addWhitespace: boolean = true
  ): Promise<YouTrackArticle> {
    return prependContent(articleId, content, addWhitespace);
  }

  async replaceInContent(
    articleId: string,
    search: string,
    replacement: string
  ): Promise<YouTrackArticle> {
    return replaceInContent(articleId, search, replacement);
  }

  // ── Hierarchy ────────────────────────────────────────────────────────────

  async getChildren(articleId: string): Promise<YouTrackArticle[]> {
    return getChildArticles(articleId);
  }

  async getParent(articleId: string): Promise<YouTrackArticle | null> {
    return getParentArticle(articleId);
  }

  async setParent(
    articleId: string,
    parentId: string
  ): Promise<YouTrackArticle> {
    return setParentArticle(articleId, parentId);
  }

  async removeParent(articleId: string): Promise<YouTrackArticle> {
    return removeParentArticle(articleId);
  }

  // ── Tags ─────────────────────────────────────────────────────────────────

  async listProjectTags(projectKey: string): Promise<YouTrackTag[]> {
    return listProjectTags(projectKey);
  }
}
