/**
 * Outbound port for YouTrack issue operations.
 *
 * Tools depend on this interface, not on the HTTP client or any specific
 * YouTrack implementation. Concrete adapters live in src/adapters/youtrack/.
 */

import { YouTrackIssue } from "../youtrack/types.js";

export interface BulkUpdateInput {
  id: string;
  fields: Record<string, unknown>;
}

export interface IIssueRepository {
  // Core CRUD
  search(query?: string, top?: number): Promise<YouTrackIssue[]>;
  get(id: string): Promise<YouTrackIssue>;
  create(projectKey: string, summary: string, fields?: Record<string, unknown>): Promise<YouTrackIssue>;
  update(id: string, fields: Record<string, unknown>): Promise<YouTrackIssue>;
  delete(id: string): Promise<void>;
  bulkUpdate(updates: BulkUpdateInput[]): Promise<YouTrackIssue[]>;

  // Convenience queries
  getRecent(top?: number, days?: number): Promise<YouTrackIssue[]>;
  getMine(top?: number): Promise<YouTrackIssue[]>;
  getByProject(projectKey: string, top?: number): Promise<YouTrackIssue[]>;
  getByState(projectKey: string, state: string, top?: number): Promise<YouTrackIssue[]>;
  getUnresolved(projectKey?: string, top?: number): Promise<YouTrackIssue[]>;
  getByAssignee(login: string, top?: number): Promise<YouTrackIssue[]>;
  getOverdue(projectKey?: string, top?: number): Promise<YouTrackIssue[]>;
}
