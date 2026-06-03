/**
 * Cache-aside decorator for IProjectRepository.
 *
 * Projects change rarely (list, get, states, members, versions). Wrapping
 * the YouTrack adapter in this decorator keeps the cache concern completely
 * separate from the HTTP concern — each class has a single responsibility.
 *
 * Cache keys use a consistent prefix ("project:") so they can be invalidated
 * in bulk when a project-mutation event fires.
 *
 * Usage:
 *   const repo = new CachedProjectRepository(
 *     new YouTrackProjectRepository(),
 *     getMetadataCache()
 *   );
 */

import { IProjectRepository } from "../../ports/project-repository.js";
import { Project, User } from "../../youtrack/types.js";
import {
  ProjectCreationOptions,
  ProjectCreationResult,
  ProjectCapabilities,
  ProjectFieldValues,
} from "../../youtrack/projects.js";
import { IMetadataCache } from "../../cache/metadata-cache.js";

export class CachedProjectRepository implements IProjectRepository {
  constructor(
    private readonly inner: IProjectRepository,
    private readonly cache: IMetadataCache
  ) {}

  // ── Cached reads ─────────────────────────────────────────────────────────

  async list(): Promise<Project[]> {
    return this.cache.get("project:list", () => this.inner.list());
  }

  async get(projectKey: string): Promise<Project> {
    return this.cache.get(`project:get:${projectKey}`, () =>
      this.inner.get(projectKey)
    );
  }

  async getStates(projectKey: string): Promise<unknown[]> {
    return this.cache.get(`project:states:${projectKey}`, () =>
      this.inner.getStates(projectKey)
    );
  }

  async getMembers(projectKey: string): Promise<User[]> {
    return this.cache.get(`project:members:${projectKey}`, () =>
      this.inner.getMembers(projectKey)
    );
  }

  async getVersions(projectKey: string): Promise<unknown[]> {
    return this.cache.get(`project:versions:${projectKey}`, () =>
      this.inner.getVersions(projectKey)
    );
  }

  async getStats(projectKey: string): Promise<unknown> {
    // Stats are volatile — cache with a short natural TTL (rely on cache default)
    return this.cache.get(`project:stats:${projectKey}`, () =>
      this.inner.getStats(projectKey)
    );
  }

  async assessCapabilities(projectKey: string): Promise<ProjectCapabilities> {
    return this.cache.get(`project:capabilities:${projectKey}`, () =>
      this.inner.assessCapabilities(projectKey)
    );
  }

  async getFieldValues(projectKey: string): Promise<ProjectFieldValues> {
    return this.cache.get(`project:fieldValues:${projectKey}`, () =>
      this.inner.getFieldValues(projectKey)
    );
  }

  // ── Mutations (pass-through + cache invalidation) ────────────────────────

  async create(options: ProjectCreationOptions): Promise<ProjectCreationResult> {
    const result = await this.inner.create(options);
    // Invalidate the list and the new project's own entries so the next read
    // reflects the newly created project.
    this.invalidateProject(result.key);
    this.cache.invalidate("project:list");
    return result;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private invalidateProject(projectKey: string): void {
    for (const suffix of [
      "get",
      "states",
      "members",
      "versions",
      "stats",
      "capabilities",
      "fieldValues",
    ]) {
      this.cache.invalidate(`project:${suffix}:${projectKey}`);
    }
  }
}
