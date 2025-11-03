// Time tracking and work item operations

import { getYouTrackClient } from "./client.js";
import { WorkItem } from "./types.js";

const client = () => getYouTrackClient();

export async function addWorkItem(
  id: string, 
  duration: number, 
  description?: string, 
  date?: string
): Promise<WorkItem> {
  const body: any = { 
    duration: { minutes: duration },
    type: { name: "Development" }
  };
  
  if (description) body.text = description;
  if (date) body.date = date;
  
  return client().request(
    `/api/issues/${encodeURIComponent(id)}/timeTracking/workItems`, 
    { method: "POST", body }
  );
}

export async function getWorkItems(id: string): Promise<WorkItem[]> {
  const fields = client().getStandardFields('workItem');
  return client().request(
    `/api/issues/${encodeURIComponent(id)}/timeTracking/workItems?fields=${fields}`
  );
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
  const body = { 
    duration: { minutes },
    type: { name: "Testing" },
    text: description || "Testing work"
  };
  
  return client().request(
    `/api/issues/${encodeURIComponent(issueId)}/timeTracking/workItems`, 
    { method: "POST", body }
  );
}

export async function logReviewTime(issueId: string, minutes: number, description?: string): Promise<WorkItem> {
  const body = { 
    duration: { minutes },
    type: { name: "Code Review" },
    text: description || "Code review"
  };
  
  return client().request(
    `/api/issues/${encodeURIComponent(issueId)}/timeTracking/workItems`, 
    { method: "POST", body }
  );
}