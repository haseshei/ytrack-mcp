// Time tracking and work item operations

import { getYouTrackClient } from "./client.js";
import { WorkItem } from "./types.js";
import { MCPError, YouTrackErrorHandler } from "../error-handling.js";
import { createLogger, LogLevel } from "../logging/logger.js";

const client = () => getYouTrackClient();
const logger = createLogger('YouTrackTimeTracking', LogLevel.INFO);

export async function addWorkItem(
  id: string,
  duration: number,
  description?: string,
  date?: string
): Promise<WorkItem> {
  try {
    logger.debug('Adding work item', { issueId: id, duration, hasDescription: !!description, date });

    // Do NOT include a type field by default — YouTrack requires work type IDs,
    // not name lookups, and the available types vary per instance configuration.
    // Callers that need a specific type should use logTestingTime / logReviewTime
    // or pass the type's internal ID explicitly.
    const body: any = {
      duration: { minutes: duration }
    };

    if (description) body.text = description;
    if (date) body.date = date;
    
    const workItem = await client().request(
      `/api/issues/${encodeURIComponent(id)}/timeTracking/workItems`, 
      { method: "POST", body }
    );
    
    logger.info('Work item added successfully', { issueId: id, duration, workItemId: workItem.id });
    
    return workItem;
  } catch (error) {
    // Log error with context
    logger.error('Failed to add work item', {
      operation: 'addWorkItem',
      issueId: id,
      duration,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'addWorkItem');
    }
    
    throw error;
  }
}

export async function getWorkItems(id: string): Promise<WorkItem[]> {
  try {
    logger.debug('Getting work items', { issueId: id });
    
    const fields = client().getStandardFields('workItem');
    const workItems = await client().request(
      `/api/issues/${encodeURIComponent(id)}/timeTracking/workItems?fields=${fields}`
    );
    
    logger.info('Work items retrieved successfully', { issueId: id, count: workItems.length });
    
    return workItems;
  } catch (error) {
    // Log error with context
    logger.error('Failed to get work items', {
      operation: 'getWorkItems',
      issueId: id,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'getWorkItems');
    }
    
    throw error;
  }
}

export async function updateWorkItem(
  issueId: string, 
  workItemId: string, 
  duration?: number, 
  description?: string
): Promise<WorkItem> {
  const body: any = {};
  
  if (duration !== undefined) body.duration = { minutes: duration };
  if (description !== undefined) body.text = description;
  
  return client().request(
    `/api/issues/${encodeURIComponent(issueId)}/timeTracking/workItems/${workItemId}`, 
    { method: "POST", body }
  );
}

export async function deleteWorkItem(issueId: string, workItemId: string): Promise<void> {
  await client().request(
    `/api/issues/${encodeURIComponent(issueId)}/timeTracking/workItems/${workItemId}`, 
    { method: "DELETE" }
  );
}

// Time tracking utilities
export async function getTotalTimeSpent(issueId: string): Promise<number> {
  const workItems = await getWorkItems(issueId);
  return workItems.reduce((total, item) => total + item.duration.minutes, 0);
}

export async function getTimeSpentByUser(issueId: string, userLogin: string): Promise<number> {
  const workItems = await getWorkItems(issueId);
  return workItems
    .filter(item => item.author.login === userLogin)
    .reduce((total, item) => total + item.duration.minutes, 0);
}

// Convenience methods for common time entries
export async function logDevelopmentTime(issueId: string, minutes: number, description?: string): Promise<WorkItem> {
  return addWorkItem(issueId, minutes, description || "Development work");
}

export async function logTestingTime(issueId: string, minutes: number, description?: string): Promise<WorkItem> {
  // Work type name lookups are unreliable across YouTrack instances — omit the type
  // field and log with description only; the caller provides context via description.
  const body: any = {
    duration: { minutes },
    text: description || "Testing work"
  };

  return client().request(
    `/api/issues/${encodeURIComponent(issueId)}/timeTracking/workItems`,
    { method: "POST", body }
  );
}

export async function logReviewTime(issueId: string, minutes: number, description?: string): Promise<WorkItem> {
  const body: any = {
    duration: { minutes },
    text: description || "Code review"
  };

  return client().request(
    `/api/issues/${encodeURIComponent(issueId)}/timeTracking/workItems`,
    { method: "POST", body }
  );
}