/**
 * Outbound port for YouTrack article (knowledge base) operations.
 */

import { YouTrackArticle, YouTrackTag, ArticleCreateInput, ArticleUpdateInput } from "../youtrack/types.js";

export interface ArticleListOptions {
  projectKey?: string | undefined;
  skip?: number | undefined;
  top?: number | undefined;
}

export interface IArticleRepository {
  // Core CRUD
  list(options?: ArticleListOptions): Promise<YouTrackArticle[]>;
  get(articleId: string): Promise<YouTrackArticle>;
  create(input: ArticleCreateInput): Promise<YouTrackArticle>;
  update(articleId: string, input: ArticleUpdateInput): Promise<YouTrackArticle>;
  delete(articleId: string): Promise<void>;

  // Content manipulation
  appendContent(articleId: string, content: string, addWhitespace?: boolean): Promise<YouTrackArticle>;
  prependContent(articleId: string, content: string, addWhitespace?: boolean): Promise<YouTrackArticle>;
  replaceInContent(articleId: string, search: string, replacement: string): Promise<YouTrackArticle>;

  // Hierarchy
  getChildren(articleId: string): Promise<YouTrackArticle[]>;
  getParent(articleId: string): Promise<YouTrackArticle | null>;
  setParent(articleId: string, parentId: string): Promise<YouTrackArticle>;
  removeParent(articleId: string): Promise<YouTrackArticle>;

  // Tags
  listProjectTags(projectKey: string): Promise<YouTrackTag[]>;
}
