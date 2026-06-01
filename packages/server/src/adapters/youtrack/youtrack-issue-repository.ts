/**
 * YouTrack HTTP adapter for IIssueRepository.
 *
 * Delegates to the existing module-level functions in src/youtrack/issues.ts,
 * which handle transport, retries, and error wrapping. This class is a thin
 * shell that satisfies the IIssueRepository port without changing any logic.
 */

import {
  IIssueRepository,
  BulkUpdateInput,
} from "../../ports/issue-repository.js";
import { YouTrackIssue } from "../../youtrack/types.js";
import {
  searchIssues,
  getIssue,
  createIssue,
  updateIssue,
  deleteIssue,
  bulkUpdateIssues,
  getRecentIssues,
  getMyIssues,
  getIssuesByProject,
  getIssuesByState,
  getUnresolvedIssues,
  getIssuesByAssignee,
  getOverdueIssues,
} from "../../youtrack/issues.js";
import { PerIssueBulkUpdate } from "../../youtrack/types.js";

export class YouTrackIssueRepository implements IIssueRepository {
  async search(query?: string, top?: number): Promise<YouTrackIssue[]> {
    return searchIssues(query ?? "", top);
  }

  async get(id: string): Promise<YouTrackIssue> {
    return getIssue(id);
  }

  async create(
    projectKey: string,
    summary: string,
    fields?: Record<string, unknown>
  ): Promise<YouTrackIssue> {
    // Pull description out of fields if provided so createIssue can set it
    // at the root level (not inside customFields).
    const { description, ...rest } = (fields ?? {}) as Record<string, any>;
    return createIssue(
      projectKey,
      summary,
      description as string | undefined,
      Object.keys(rest).length > 0 ? rest : undefined
    );
  }

  async update(
    id: string,
    fields: Record<string, unknown>
  ): Promise<YouTrackIssue> {
    return updateIssue(id, fields as Record<string, any>);
  }

  async delete(id: string): Promise<void> {
    return deleteIssue(id);
  }

  async bulkUpdate(updates: BulkUpdateInput[]): Promise<YouTrackIssue[]> {
    // Convert port-style per-issue updates to the internal PerIssueBulkUpdate format.
    const input: PerIssueBulkUpdate = {
      updates: updates.map((u) => ({
        issueId: u.id,
        fields: u.fields as Record<string, any>,
      })),
    };

    const result = await bulkUpdateIssues(input);

    // Extract successfully updated issues; filter out entries that lack an issue
    // (the orchestrator returns compact format for large batches).
    return result.successful
      .map((entry) => entry.issue)
      .filter((issue): issue is YouTrackIssue => issue !== undefined);
  }

  async getRecent(top?: number, days?: number): Promise<YouTrackIssue[]> {
    return getRecentIssues(top, days);
  }

  async getMine(top?: number): Promise<YouTrackIssue[]> {
    return getMyIssues(top);
  }

  async getByProject(
    projectKey: string,
    top?: number
  ): Promise<YouTrackIssue[]> {
    return getIssuesByProject(projectKey, top);
  }

  async getByState(
    projectKey: string,
    state: string,
    top?: number
  ): Promise<YouTrackIssue[]> {
    return getIssuesByState(projectKey, state, top);
  }

  async getUnresolved(
    projectKey?: string,
    top?: number
  ): Promise<YouTrackIssue[]> {
    return getUnresolvedIssues(projectKey, top);
  }

  async getByAssignee(login: string, top?: number): Promise<YouTrackIssue[]> {
    return getIssuesByAssignee(login, top);
  }

  async getOverdue(
    projectKey?: string,
    top?: number
  ): Promise<YouTrackIssue[]> {
    return getOverdueIssues(projectKey, top);
  }
}
