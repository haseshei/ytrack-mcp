/**
 * Cache-aside decorator for IIssueRepository (search results only).
 *
 * Issue searches — especially the convenience queries like getMine(),
 * getRecent(), getByProject() — are called frequently and have a natural
 * short TTL. Mutations (create, update, delete, bulkUpdate) pass straight
 * through and do NOT invalidate search caches, because search caches are
 * volatile by design and will expire quickly on their own.
 *
 * If you need mutation-driven invalidation for a specific use case, extend
 * this decorator to call cache.invalidate() with the relevant key pattern
 * after each write.
 *
 * Usage:
 *   const repo = new CachedIssueRepository(
 *     new YouTrackIssueRepository(),
 *     getMetadataCache()
 *   );
 */

import { IIssueRepository, BulkUpdateInput } from "../../ports/issue-repository.js";
import { YouTrackIssue } from "../../youtrack/types.js";
import { IMetadataCache } from "../../performance/metadata-cache.js";

export class CachedIssueRepository implements IIssueRepository {
  constructor(
    private readonly inner: IIssueRepository,
    private readonly cache: IMetadataCache
  ) {}

  // ── Cached search queries ────────────────────────────────────────────────

  async search(query?: string, top?: number): Promise<YouTrackIssue[]> {
    const key = `issue:search:${query ?? ""}:${top ?? ""}`;
    return this.cache.get(key, () => this.inner.search(query, top));
  }

  async getRecent(top?: number, days?: number): Promise<YouTrackIssue[]> {
    const key = `issue:recent:${top ?? ""}:${days ?? ""}`;
    return this.cache.get(key, () => this.inner.getRecent(top, days));
  }

  async getMine(top?: number): Promise<YouTrackIssue[]> {
    const key = `issue:mine:${top ?? ""}`;
    return this.cache.get(key, () => this.inner.getMine(top));
  }

  async getByProject(
    projectKey: string,
    top?: number
  ): Promise<YouTrackIssue[]> {
    const key = `issue:byProject:${projectKey}:${top ?? ""}`;
    return this.cache.get(key, () => this.inner.getByProject(projectKey, top));
  }

  async getByState(
    projectKey: string,
    state: string,
    top?: number
  ): Promise<YouTrackIssue[]> {
    const key = `issue:byState:${projectKey}:${state}:${top ?? ""}`;
    return this.cache.get(key, () =>
      this.inner.getByState(projectKey, state, top)
    );
  }

  async getUnresolved(
    projectKey?: string,
    top?: number
  ): Promise<YouTrackIssue[]> {
    const key = `issue:unresolved:${projectKey ?? ""}:${top ?? ""}`;
    return this.cache.get(key, () =>
      this.inner.getUnresolved(projectKey, top)
    );
  }

  async getByAssignee(login: string, top?: number): Promise<YouTrackIssue[]> {
    const key = `issue:byAssignee:${login}:${top ?? ""}`;
    return this.cache.get(key, () => this.inner.getByAssignee(login, top));
  }

  async getOverdue(
    projectKey?: string,
    top?: number
  ): Promise<YouTrackIssue[]> {
    const key = `issue:overdue:${projectKey ?? ""}:${top ?? ""}`;
    return this.cache.get(key, () => this.inner.getOverdue(projectKey, top));
  }

  // ── Point-lookup (cached) ────────────────────────────────────────────────

  async get(id: string): Promise<YouTrackIssue> {
    return this.cache.get(`issue:get:${id}`, () => this.inner.get(id));
  }

  // ── Mutations (pass-through, no cache invalidation) ──────────────────────

  async create(
    projectKey: string,
    summary: string,
    fields?: Record<string, unknown>
  ): Promise<YouTrackIssue> {
    return this.inner.create(projectKey, summary, fields);
  }

  async update(
    id: string,
    fields: Record<string, unknown>
  ): Promise<YouTrackIssue> {
    // Invalidate the point-lookup for this issue so the next get() is fresh.
    this.cache.invalidate(`issue:get:${id}`);
    return this.inner.update(id, fields);
  }

  async delete(id: string): Promise<void> {
    this.cache.invalidate(`issue:get:${id}`);
    return this.inner.delete(id);
  }

  async bulkUpdate(updates: BulkUpdateInput[]): Promise<YouTrackIssue[]> {
    // Invalidate point-lookups for every updated issue.
    for (const u of updates) {
      this.cache.invalidate(`issue:get:${u.id}`);
    }
    return this.inner.bulkUpdate(updates);
  }
}
