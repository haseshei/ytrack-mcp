/**
 * YouTrack HTTP adapter for IWorkItemRepository.
 *
 * Delegates to the existing module-level functions in src/youtrack/time-tracking.ts.
 */

import { IWorkItemRepository } from "../../ports/work-item-repository.js";
import { WorkItem } from "../../youtrack/types.js";
import {
  addWorkItem,
  getWorkItems,
  updateWorkItem,
  deleteWorkItem,
  getTotalTimeSpent,
  getTimeSpentByUser,
  logTestingTime,
  logReviewTime,
} from "../../youtrack/time-tracking.js";

export class YouTrackWorkItemRepository implements IWorkItemRepository {
  async add(
    issueId: string,
    durationMinutes: number,
    description?: string,
    date?: string,
    workType?: string
  ): Promise<WorkItem> {
    if (workType === "Testing") {
      return logTestingTime(issueId, durationMinutes, description);
    }
    if (workType === "Code Review") {
      return logReviewTime(issueId, durationMinutes, description);
    }
    return addWorkItem(issueId, durationMinutes, description, date);
  }

  async list(issueId: string): Promise<WorkItem[]> {
    return getWorkItems(issueId);
  }

  async update(
    issueId: string,
    workItemId: string,
    durationMinutes: number,
    description?: string
  ): Promise<WorkItem> {
    return updateWorkItem(issueId, workItemId, durationMinutes, description);
  }

  async delete(issueId: string, workItemId: string): Promise<void> {
    return deleteWorkItem(issueId, workItemId);
  }

  async totalTime(issueId: string): Promise<number> {
    return getTotalTimeSpent(issueId);
  }

  async timeByUser(issueId: string, userLogin: string): Promise<number> {
    return getTimeSpentByUser(issueId, userLogin);
  }
}
