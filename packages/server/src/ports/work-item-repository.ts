/**
 * Outbound port for YouTrack time-tracking (work item) operations.
 */

import { WorkItem } from "../youtrack/types.js";

export interface IWorkItemRepository {
  add(issueId: string, durationMinutes: number, description?: string, date?: string, workType?: string): Promise<WorkItem>;
  list(issueId: string): Promise<WorkItem[]>;
  update(issueId: string, workItemId: string, durationMinutes: number, description?: string): Promise<WorkItem>;
  delete(issueId: string, workItemId: string): Promise<void>;
  totalTime(issueId: string): Promise<number>;
  timeByUser(issueId: string, userLogin: string): Promise<number>;
}
