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
  BulkUpdateOptions,
  BulkUpdateResult,
  LinkDirection,
} from "../../ports/issue-repository.js";
import { YouTrackIssue, Attachment, IssueFieldsInput, IssueActivity } from "../../youtrack/types.js";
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
  getIssueHistory,
} from "../../youtrack/issues.js";
import {
  assignIssue,
  unassignIssue,
  moveIssueToState,
} from "../../youtrack/workflow.js";
import {
  createLink,
  validateIssueIds,
} from "../../youtrack/issue-links.js";
import { getAttachments } from "../../youtrack/attachments.js";
import { applyCommand } from "../../youtrack/commands.js";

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
    fields?: IssueFieldsInput
  ): Promise<YouTrackIssue> {
    // Pull description out of fields if provided so createIssue can set it
    // at the root level (not inside customFields).
    const { description, ...rest } = fields ?? {};
    return createIssue(
      projectKey,
      summary,
      typeof description === "string" ? description : undefined,
      Object.keys(rest).length > 0 ? rest : undefined
    );
  }

  async update(
    id: string,
    fields: IssueFieldsInput
  ): Promise<YouTrackIssue> {
    return updateIssue(id, fields);
  }

  async delete(id: string): Promise<void> {
    return deleteIssue(id);
  }

  async bulkUpdate(input: BulkUpdateInput, options?: BulkUpdateOptions): Promise<BulkUpdateResult> {
    return bulkUpdateIssues(input, options);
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

  async moveToState(id: string, stateName: string): Promise<YouTrackIssue> {
    return moveIssueToState(id, stateName);
  }

  async assign(id: string, login: string): Promise<YouTrackIssue> {
    return assignIssue(id, login);
  }

  async unassign(id: string): Promise<YouTrackIssue> {
    return unassignIssue(id);
  }

  async createLink(fromId: string, toId: string, linkType: string, direction: LinkDirection = "outward"): Promise<void> {
    return createLink(fromId, toId, linkType, direction);
  }

  async validateIds(ids: string[]): Promise<{ valid: string[]; invalid: string[] }> {
    return validateIssueIds(ids);
  }

  async applyCommand(params: { issueId: string; command: string; silent?: boolean; comment?: string }): Promise<void> {
    return applyCommand(params);
  }

  async getAttachments(id: string): Promise<Attachment[]> {
    return getAttachments(id);
  }

  async getHistory(id: string, top?: number): Promise<IssueActivity[]> {
    return getIssueHistory(id, top);
  }
}
