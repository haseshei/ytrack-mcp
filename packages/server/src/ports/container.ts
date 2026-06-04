/**
 * Repository container — the DI root for all outbound ports.
 *
 * At server startup, `mcp-multi-transport-server.ts` calls
 * `setRepositoryContainer(container)` with a fully wired container.
 * Tools call `getRepositoryContainer()` to access the active
 * implementations without depending on the HTTP client directly.
 *
 * Migration guide for tool files:
 *   // Before:
 *   import * as Issues from "../../youtrack/issues.js";
 *   await Issues.searchIssues(query);
 *
 *   // After:
 *   import { getRepositoryContainer } from "../../ports/container.js";
 *   await getRepositoryContainer().issues.search(query);
 */

import { IIssueRepository } from "./issue-repository.js";
import { IProjectRepository } from "./project-repository.js";
import { IArticleRepository } from "./article-repository.js";
import { IWorkItemRepository } from "./work-item-repository.js";
import { ICommentRepository } from "./comment-repository.js";
import { IUserRepository } from "./user-repository.js";

export interface RepositoryContainer {
  readonly issues: IIssueRepository;
  readonly projects: IProjectRepository;
  readonly articles: IArticleRepository;
  readonly workItems: IWorkItemRepository;
  readonly comments: ICommentRepository;
  readonly users: IUserRepository;
}

let container: RepositoryContainer | null = null;

/**
 * Register the active container. Called once at server startup.
 * Calling this a second time replaces the previous container (useful in tests).
 */
export function setRepositoryContainer(c: RepositoryContainer): void {
  container = c;
}

/**
 * Retrieve the active container. Throws if called before
 * `setRepositoryContainer()` — a hard fail prevents silent use of
 * an un-initialised container.
 */
export function getRepositoryContainer(): RepositoryContainer {
  if (!container) {
    throw new Error(
      "RepositoryContainer has not been initialised. " +
        "Call setRepositoryContainer() during server startup before using repositories."
    );
  }
  return container;
}
