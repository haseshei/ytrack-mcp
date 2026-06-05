/**
 * Outbound port for YouTrack issue operations.
 *
 * Tools depend on this interface, not on the HTTP client or any specific
 * YouTrack implementation. Concrete adapters live in src/adapters/youtrack/.
 */

import { YouTrackIssue, Attachment, BulkUpdateInput, BulkUpdateResult, IssueFieldsInput, IssueActivity } from "../youtrack/types.js";

export { BulkUpdateInput, BulkUpdateResult };

export interface BulkUpdateOptions {
  responseFormat?: "compact" | "detailed";
  batchSize?: number;
  concurrency?: number;
}

/** Link direction — matches YouTrack's OUTWARD / INWARD semantics. */
export type LinkDirection = "outward" | "inward";

export interface IIssueRepository {
  // Core CRUD
  search(query?: string, top?: number): Promise<YouTrackIssue[]>;
  get(id: string): Promise<YouTrackIssue>;
  create(projectKey: string, summary: string, fields?: IssueFieldsInput): Promise<YouTrackIssue>;
  update(id: string, fields: IssueFieldsInput): Promise<YouTrackIssue>;
  delete(id: string): Promise<void>;
  bulkUpdate(input: BulkUpdateInput, options?: BulkUpdateOptions): Promise<BulkUpdateResult>;

  // Workflow transitions
  moveToState(id: string, stateName: string): Promise<YouTrackIssue>;
  assign(id: string, login: string): Promise<YouTrackIssue>;
  unassign(id: string): Promise<YouTrackIssue>;

  // Issue links
  createLink(fromId: string, toId: string, linkType: string, direction?: LinkDirection): Promise<void>;
  validateIds(ids: string[]): Promise<{ valid: string[]; invalid: string[] }>;

  // Commands
  applyCommand(params: { issueId: string; command: string; silent?: boolean; comment?: string }): Promise<void>;

  // Attachments
  getAttachments(id: string): Promise<Attachment[]>;

  // History / activity stream
  getHistory(id: string, top?: number): Promise<IssueActivity[]>;

  // Convenience queries
  getRecent(top?: number, days?: number): Promise<YouTrackIssue[]>;
  getMine(top?: number): Promise<YouTrackIssue[]>;
  getByProject(projectKey: string, top?: number): Promise<YouTrackIssue[]>;
  getByState(projectKey: string, state: string, top?: number): Promise<YouTrackIssue[]>;
  getUnresolved(projectKey?: string, top?: number): Promise<YouTrackIssue[]>;
  getByAssignee(login: string, top?: number): Promise<YouTrackIssue[]>;
  getOverdue(projectKey?: string, top?: number): Promise<YouTrackIssue[]>;
}
