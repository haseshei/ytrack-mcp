// Issue management operations

import { getYouTrackClient } from "./client.js";
import { YouTrackQueryBuilder } from "./query-builder.js";
import { YouTrackIssue, BulkUpdateInput, BulkUpdateResult } from "./types.js";
import { LIMITS } from "../config/index.js";
import { MCPError, ErrorType, YouTrackErrorHandler } from "../error-handling.js";
import { createLogger, LogLevel } from "../logging/logger.js";

const client = () => getYouTrackClient();
const logger = createLogger('YouTrackIssues', LogLevel.INFO);

// Standard YouTrack issue fields that go in the request body root, not in the customFields array
const STANDARD_ISSUE_FIELDS = [
  'summary',
  'description',
  'project',
  'created',
  'updated',
  'resolved',
  'reporter',
  'updater',
  'visibility'
];

// Core CRUD operations
export async function searchIssues(query: string = ""): Promise<YouTrackIssue[]> {
  try {
    logger.debug('Searching issues', { query });
    
    const fields = client().getStandardFields('issue');
    const issues = await client().request(`/api/issues?fields=${fields}&query=${encodeURIComponent(query)}`);
    
    logger.info(`Found ${issues.length} issues`, { query, count: issues.length });
    
    return issues.map((issue: any) => client().transformIssue(issue));
  } catch (error) {
    // Log error with context
    logger.error('Failed to search issues', {
      operation: 'searchIssues',
      query,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'searchIssues');
    }
    
    throw error;
  }
}

export async function getIssue(id: string): Promise<YouTrackIssue> {
  try {
    logger.debug('Getting issue', { issueId: id });
    
    const fields = client().getStandardFields('issue');
    const issue = await client().request(`/api/issues/${encodeURIComponent(id)}?fields=${fields}`);
    
    logger.info('Issue retrieved successfully', { issueId: id });
    
    return client().transformIssue(issue);
  } catch (error) {
    // Log error with context
    logger.error('Failed to get issue', {
      operation: 'getIssue',
      issueId: id,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'getIssue');
    }
    
    throw error;
  }
}

export async function createIssue(
  projectKey: string, 
  summary: string, 
  description?: string, 
  fields?: Record<string, any>
): Promise<YouTrackIssue> {
  try {
    logger.debug('Creating issue', { projectKey, summary, hasDescription: !!description, fieldCount: fields ? Object.keys(fields).length : 0 });
    
    const projectId = await findProjectByKey(projectKey);
    const body: any = { project: { id: projectId }, summary };
    
    if (description) body.description = description;
    if (fields) body.customFields = client().transformCustomFields(fields);
    
    const responseFields = client().getStandardFields('issue');
    const issue = await client().request(`/api/issues?fields=${responseFields}`, { 
      method: "POST", 
      body 
    });
    
    logger.info('Issue created successfully', { projectKey, issueId: issue.idReadable });
    
    return client().transformIssue(issue);
  } catch (error) {
    // Log error with context
    logger.error('Failed to create issue', {
      operation: 'createIssue',
      projectKey,
      summary,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'createIssue');
    }
    
    throw error;
  }
}

export async function updateIssue(id: string, fields: Record<string, any>): Promise<YouTrackIssue> {
  try {
    logger.debug('Updating issue', { issueId: id, fieldCount: Object.keys(fields).length });
    
    // YouTrack API has two types of fields with different request formats:
    // 1. Standard fields (summary, description, project, etc.) go at the root level of the request body
    // 2. Custom fields (Priority, State, Assignee, etc.) go in a customFields array
    // We need to separate them to build the correct API request structure
    const standardFields: Record<string, any> = {};
    const customFieldsInput: Record<string, any> = {};
    
    for (const [key, value] of Object.entries(fields)) {
      // Normalize field name to lowercase for comparison with STANDARD_ISSUE_FIELDS list
      // This allows users to pass "Summary" or "SUMMARY" and still match "summary"
      const normalizedKey = key.toLowerCase();
      
      if (STANDARD_ISSUE_FIELDS.includes(normalizedKey)) {
        // Standard fields must use lowercase keys in the API request
        // Example: { "summary": "New title", "description": "New desc" }
        standardFields[normalizedKey] = value;
      } else {
        // Custom fields preserve original capitalization because YouTrack custom field names
        // are case-sensitive (e.g., "Priority" vs "priority" could be different fields)
        customFieldsInput[key] = value;
      }
    }
    
    // Build request body structure according to YouTrack API requirements:
    // {
    //   "summary": "...",           // Standard fields at root
    //   "description": "...",        // Standard fields at root
    //   "customFields": [            // Custom fields in array
    //     { "name": "Priority", "value": { "name": "High" } }
    //   ]
    // }
    const body: any = { ...standardFields };
    
    // Only include customFields array if there are custom fields to update
    // This avoids sending an empty array which could cause API issues
    if (Object.keys(customFieldsInput).length > 0) {
      body.customFields = client().transformCustomFields(customFieldsInput);
    }
    
    const responseFields = client().getStandardFields('issue');
    const issue = await client().request(
      `/api/issues/${encodeURIComponent(id)}?fields=${responseFields}`, 
      { method: "POST", body }
    );
    
    logger.info('Issue updated successfully', { issueId: id });
    
    return client().transformIssue(issue);
  } catch (error) {
    // Log error with context
    logger.error('Failed to update issue', {
      operation: 'updateIssue',
      issueId: id,
      fields: Object.keys(fields),
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'updateIssue');
    }
    
    throw error;
  }
}

export async function deleteIssue(id: string): Promise<void> {
  try {
    logger.debug('Deleting issue', { issueId: id });
    
    await client().request(`/api/issues/${encodeURIComponent(id)}`, { method: "DELETE" });
    
    logger.info('Issue deleted successfully', { issueId: id });
  } catch (error) {
    // Log error with context
    logger.error('Failed to delete issue', {
      operation: 'deleteIssue',
      issueId: id,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'deleteIssue');
    }
    
    throw error;
  }
}

export async function bulkUpdateIssues(input: BulkUpdateInput): Promise<BulkUpdateResult> {
  try {
    // Normalize input to per-issue format
    const updates = 'updates' in input 
      ? input.updates 
      : input.issueIds.map(issueId => ({ issueId, fields: input.fields }));
    
    logger.info('Starting bulk update', { updateCount: updates.length });
    
    // Process all updates concurrently using Promise.allSettled
    const results = await Promise.allSettled(
      updates.map(({ issueId, fields }) => 
        updateIssue(issueId, fields)
          .then(issue => ({ issueId, issue }))
      )
    );
    
    // Separate fulfilled and rejected promises into successful and failed arrays
    const successful: Array<{ issueId: string; issue: YouTrackIssue }> = [];
    const failed: Array<{ issueId: string; error: string }> = [];
    
    results.forEach((result, index) => {
      const issueId = updates[index].issueId;
      
      if (result.status === 'fulfilled') {
        // Extract issue data from successful updates
        successful.push(result.value);
      } else {
        // Extract error messages from failed updates
        const errorMessage = result.reason instanceof Error 
          ? result.reason.message 
          : String(result.reason);
        failed.push({ issueId, error: errorMessage });
        
        // Log individual failure
        logger.warn('Issue update failed in bulk operation', {
          issueId,
          error: errorMessage
        });
      }
    });
    
    logger.info('Bulk update completed', {
      total: updates.length,
      succeeded: successful.length,
      failed: failed.length
    });
    
    // Build summary object with total/succeeded/failed counts
    return {
      successful,
      failed,
      summary: {
        total: updates.length,
        succeeded: successful.length,
        failed: failed.length
      }
    };
  } catch (error) {
    // Log error with context
    logger.error('Failed to execute bulk update', {
      operation: 'bulkUpdateIssues',
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'bulkUpdateIssues');
    }
    
    throw error;
  }
}

// Helper function for consistent error handling in search operations
async function executeSearch(
  operationName: string,
  query: string,
  orderBy: string | undefined,
  top: number,
  context: Record<string, any>
): Promise<YouTrackIssue[]> {
  try {
    logger.debug(`Executing ${operationName}`, context);
    
    const fields = client().getStandardFields('issue');
    // Use orderBy if provided, otherwise default to 'updated'
    const sortBy = orderBy || 'updated';
    const issues = await client().request(
      `/api/issues?fields=${fields}&query=${encodeURIComponent(query)}&orderBy=${sortBy}&top=${top}`
    );
    
    logger.info(`${operationName} completed`, { ...context, count: issues.length });
    
    return issues.map((issue: any) => client().transformIssue(issue));
  } catch (error) {
    // Log error with context
    logger.error(`${operationName} failed`, {
      operation: operationName,
      ...context,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, operationName);
    }
    
    throw error;
  }
}

// Advanced search operations using query builder
export async function getRecentIssues(top: number = LIMITS.DEFAULT_ISSUE_LIMIT, days: number = LIMITS.DEFAULT_RECENT_DAYS): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.recent(days).limit(top).build();
  return executeSearch('getRecentIssues', query, orderBy, top, { days, limit: top });
}

export async function getMyIssues(top: number = LIMITS.DEFAULT_ISSUE_LIMIT): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.myIssues().limit(top).build();
  return executeSearch('getMyIssues', query, orderBy, top, { limit: top });
}

export async function getIssuesByProject(projectKey: string, top: number = LIMITS.DEFAULT_ISSUE_LIMIT): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.projectIssues(projectKey).limit(top).build();
  return executeSearch('getIssuesByProject', query, orderBy, top, { projectKey, limit: top });
}

export async function getIssuesByState(projectKey: string, state: string, top: number = LIMITS.DEFAULT_ISSUE_LIMIT): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.projectIssues(projectKey)
    .withState(state)
    .limit(top)
    .build();
  return executeSearch('getIssuesByState', query, orderBy, top, { projectKey, state, limit: top });
}

export async function getUnresolvedIssues(projectKey?: string, top: number = LIMITS.DEFAULT_ISSUE_LIMIT): Promise<YouTrackIssue[]> {
  const builder = new YouTrackQueryBuilder().unresolved().limit(top).orderBy('updated');
  if (projectKey) builder.inProject(projectKey);
  
  const { query, orderBy } = builder.build();
  return executeSearch('getUnresolvedIssues', query, orderBy, top, { projectKey, limit: top });
}

export async function getIssuesByAssignee(assigneeLogin: string, top: number = LIMITS.DEFAULT_ISSUE_LIMIT): Promise<YouTrackIssue[]> {
  const { query, orderBy } = new YouTrackQueryBuilder()
    .assignedTo(assigneeLogin)
    .limit(top)
    .orderBy('updated')
    .build();
  return executeSearch('getIssuesByAssignee', query, orderBy, top, { assigneeLogin, limit: top });
}

export async function getOverdueIssues(projectKey?: string, top: number = LIMITS.DEFAULT_ISSUE_LIMIT): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.overdueIssues(projectKey).limit(top).build();
  return executeSearch('getOverdueIssues', query, orderBy, top, { projectKey, limit: top });
}

// Helper function
async function findProjectByKey(shortName: string): Promise<string> {
  try {
    logger.debug('Finding project by key', { projectKey: shortName });
    
    const data = await client().request(`/api/admin/projects?fields=id,shortName&query=${encodeURIComponent(shortName)}`);
    const match = (data || []).find((p: any) => p.shortName === shortName) || data?.[0];
    
    if (!match) {
      throw new MCPError(
        `Project not found for key ${shortName}`,
        ErrorType.YOUTRACK_API_ERROR,
        {
          code: "PROJECT_NOT_FOUND",
          details: { projectKey: shortName },
          suggestions: [
            "Check if the project key is correct",
            "Verify the project exists in YouTrack",
            "Use listProjects to see available projects"
          ]
        }
      );
    }
    
    logger.debug('Project found', { projectKey: shortName, projectId: match.id });
    
    return match.id;
  } catch (error) {
    // Log error with context
    logger.error('Failed to find project', {
      operation: 'findProjectByKey',
      projectKey: shortName,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Transform to MCPError if needed
    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'findProjectByKey');
    }
    
    throw error;
  }
}