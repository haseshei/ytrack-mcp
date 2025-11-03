// Workflow and assignment operations

import { getYouTrackClient } from "./client.js";
import { YouTrackIssue } from "./types.js";

const client = () => getYouTrackClient();

// Assignment operations
export async function assignIssue(id: string, assigneeLogin: string): Promise<YouTrackIssue> {
  const body = { 
    customFields: [{ 
      name: "Assignee", 
      value: { login: assigneeLogin, $type: "User" },
      $type: "SingleUserIssueCustomField"
    }] 
  };
  
  const fields = client().getStandardFields('issue');
  const issue = await client().request(
    `/api/issues/${encodeURIComponent(id)}?fields=${fields}`, 
    { method: "POST", body }
  );
  return client().transformIssue(issue);
}

export async function unassignIssue(id: string): Promise<YouTrackIssue> {
  const body = { 
    customFields: [{ 
      name: "Assignee", 
      value: null,
      $type: "SingleUserIssueCustomField"
    }] 
  };
  
  const fields = client().getStandardFields('issue');
  const issue = await client().request(
    `/api/issues/${encodeURIComponent(id)}?fields=${fields}`, 
    { method: "POST", body }
  );
  return client().transformIssue(issue);
}

// State management
export async function moveIssueToState(id: string, stateName: string): Promise<YouTrackIssue> {
  const body = { 
    customFields: [{ 
      name: "State", 
      value: { name: stateName, $type: "StateBundleElement" },
      $type: "StateIssueCustomField"
    }] 
  };
  
  const fields = client().getStandardFields('issue');
  const issue = await client().request(
    `/api/issues/${encodeURIComponent(id)}?fields=${fields}`, 
    { method: "POST", body }
  );
  return client().transformIssue(issue);
}

// Convenience workflow methods
export async function startWork(id: string, assigneeLogin?: string): Promise<YouTrackIssue> {
  // Move to "In Progress" and optionally assign
  let issue = await moveIssueToState(id, "In Progress");
  
  if (assigneeLogin) {
    issue = await assignIssue(id, assigneeLogin);
  }
  
  return issue;
}

export async function completeIssue(id: string): Promise<YouTrackIssue> {
  return moveIssueToState(id, "Done");
}

export async function reopenIssue(id: string): Promise<YouTrackIssue> {
  return moveIssueToState(id, "Backlog");
}

export async function blockIssue(id: string, reason?: string): Promise<YouTrackIssue> {
  let issue = await moveIssueToState(id, "Blocked");
  
  // Optionally add a comment with the reason
  if (reason) {
    const { addComment } = await import("./comments.js");
    await addComment(id, `Issue blocked: ${reason}`);
  }
  
  return issue;
}