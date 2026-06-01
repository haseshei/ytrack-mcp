// Workflow and assignment operations

import { getYouTrackClient } from "./client.js";
import { YouTrackIssue } from "./types.js";
import { MCPError, YouTrackErrorHandler } from "../error-handling.js";
import { createLogger, LogLevel } from "../logging/logger.js";

const client = () => getYouTrackClient();
const logger = createLogger('YouTrackWorkflow', LogLevel.INFO);

// Assignment operations
export async function assignIssue(id: string, assigneeLogin: string): Promise<YouTrackIssue> {
  try {
    logger.debug('Assigning issue', { issueId: id, assignee: assigneeLogin });
    
    const body = { 
      customFields: [{ 
        name: "Assignee", 
        value: { login: assigneeLogin, $type: "User" },
        $type: "SingleUserIssueCustomField"
      }] 
    };
    
    // Include description when assigning (user wants to see the updated issue)
    const fields = client().getStandardFields('issue', true);
    const issue = await client().request(
      `/api/issues/${encodeURIComponent(id)}?fields=${fields}`, 
      { method: "POST", body }
    );
    
    logger.info('Issue assigned successfully', { issueId: id, assignee: assigneeLogin });
    
    return client().transformIssue(issue);
  } catch (error) {
    // Log error with context
    logger.error('Failed to assign issue', {
      operation: 'assignIssue',
      issueId: id,
      assignee: assigneeLogin,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'assignIssue');
    }
    
    throw error;
  }
}

export async function unassignIssue(id: string): Promise<YouTrackIssue> {
  try {
    logger.debug('Unassigning issue', { issueId: id });
    
    const body = { 
      customFields: [{ 
        name: "Assignee", 
        value: null,
        $type: "SingleUserIssueCustomField"
      }] 
    };
    
    // Include description when unassigning (user wants to see the updated issue)
    const fields = client().getStandardFields('issue', true);
    const issue = await client().request(
      `/api/issues/${encodeURIComponent(id)}?fields=${fields}`, 
      { method: "POST", body }
    );
    
    logger.info('Issue unassigned successfully', { issueId: id });
    
    return client().transformIssue(issue);
  } catch (error) {
    // Log error with context
    logger.error('Failed to unassign issue', {
      operation: 'unassignIssue',
      issueId: id,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'unassignIssue');
    }
    
    throw error;
  }
}

// State management
export async function moveIssueToState(id: string, stateName: string): Promise<YouTrackIssue> {
  try {
    logger.debug('Moving issue to state', { issueId: id, state: stateName });
    
    const body = { 
      customFields: [{ 
        name: "State", 
        value: { name: stateName, $type: "StateBundleElement" },
        $type: "StateIssueCustomField"
      }] 
    };
    
    // Include description when changing state (user wants to see the updated issue)
    const fields = client().getStandardFields('issue', true);
    const issue = await client().request(
      `/api/issues/${encodeURIComponent(id)}?fields=${fields}`, 
      { method: "POST", body }
    );
    
    logger.info('Issue state changed successfully', { issueId: id, state: stateName });
    
    return client().transformIssue(issue);
  } catch (error) {
    // Log error with context
    logger.error('Failed to change issue state', {
      operation: 'moveIssueToState',
      issueId: id,
      state: stateName,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'moveIssueToState');
    }
    
    throw error;
  }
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