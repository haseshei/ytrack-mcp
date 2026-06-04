// Issue management operations

import { getYouTrackClient } from "./client.js";
import { YouTrackQueryBuilder } from "./query-builder.js";
import { YouTrackIssue, BulkUpdateInput, BulkUpdateResult, IssueFieldsInput, IssueActivity } from "./types.js";
import { LIMITS } from "../config/index.js";
import { MCPError, YouTrackErrorHandler } from "../error-handling.js";
import { createLogger, LogLevel } from "../logging/logger.js";
import { findProjectByKeyCached } from "./metadata-cache-integration.js";
import { 
  BulkUpdateOrchestrator, 
  BulkUpdateOptions as OrchestratorOptions 
} from "../bulk/bulk-update-orchestrator.js";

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
export async function searchIssues(query: string = "", top?: number): Promise<YouTrackIssue[]> {
  try {
    logger.debug('Searching issues', { query, top });

    const fields = client().getStandardFields('issue');
    const topParam = top !== undefined ? `&$top=${top}` : "";
    const issues = await client().request(`/api/issues?fields=${fields}&query=${encodeURIComponent(query)}${topParam}`);
    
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
    
    // Include description when getting a specific issue
    const fields = client().getStandardFields('issue', true);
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
  fields?: IssueFieldsInput
): Promise<YouTrackIssue> {
  try {
    logger.debug('Creating issue', { projectKey, summary, hasDescription: !!description, fieldCount: fields ? Object.keys(fields).length : 0 });
    
    const projectId = await findProjectByKeyCached(projectKey);
    const body: any = { project: { id: projectId }, summary };
    
    if (description) body.description = description;
    if (fields) body.customFields = client().transformCustomFields(fields);
    
    // Exclude description from response to reduce payload size
    const responseFields = client().getStandardFields('issue', false);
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

export async function updateIssue(id: string, fields: IssueFieldsInput): Promise<YouTrackIssue> {
  try {
    logger.debug('Updating issue', { issueId: id, fieldCount: Object.keys(fields).length });

    // YouTrack API has two types of fields with different request formats:
    // 1. Standard fields (summary, description, project, etc.) go at the root level of the request body
    // 2. Custom fields (Priority, State, Assignee, etc.) go in a customFields array
    // We need to separate them to build the correct API request structure
    const standardFields: IssueFieldsInput = {};
    const customFieldsInput: IssueFieldsInput = {};
    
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
    
    // Exclude description from response to reduce payload size
    const responseFields = client().getStandardFields('issue', false);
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

export async function bulkUpdateIssues(
  input: BulkUpdateInput, 
  options?: OrchestratorOptions
): Promise<BulkUpdateResult> {
  try {
    const startTime = Date.now();
    
    // Create orchestrator instance with all performance components
    const orchestrator = new BulkUpdateOrchestrator();
    
    logger.info('Starting bulk update with orchestrator', { 
      mode: 'updates' in input ? 'per-issue' : 'uniform',
      issueCount: 'updates' in input ? input.updates.length : input.issueIds.length,
      options: options || 'default'
    });
    
    // Execute bulk update through orchestrator
    // The orchestrator handles batching, concurrency control, and response optimization
    const result = await orchestrator.execute(
      input,
      // Pass updateIssue as the update function
      async (issueId: string, fields: Record<string, any>) => {
        return await updateIssue(issueId, fields);
      },
      options
    );
    
    const duration = Date.now() - startTime;
    
    logger.info('Bulk update completed with orchestrator', {
      total: result.summary.total,
      succeeded: result.summary.succeeded,
      failed: result.summary.failed,
      duration,
      batchCount: result.summary.batchCount
    });
    
    return result;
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

export async function getIssueHistory(id: string, top: number = 20): Promise<IssueActivity[]> {
  try {
    logger.debug('Getting issue history', { issueId: id, top });

    const fields = 'id,timestamp,author(login,fullName),added(id,name,text,$type),removed(id,name,text,$type),field(id,name,$type),category(id)';
    const categories = 'CustomFieldCategory,SprintCategory,LinksCategory,IssueCreatedCategory,IssueResolvedCategory,CommentCategory';
    const activities = await client().request(
      `/api/issues/${encodeURIComponent(id)}/activities?fields=${fields}&categories=${categories}&$top=${top}`
    );

    logger.info('Issue history retrieved successfully', { issueId: id, count: activities.length });

    return activities as IssueActivity[];
  } catch (error) {
    logger.error('Failed to get issue history', {
      operation: 'getIssueHistory',
      issueId: id,
      error: error instanceof Error ? error.message : String(error)
    });

    if (!(error instanceof MCPError)) {
      throw YouTrackErrorHandler.handleYouTrackError(error, 'getIssueHistory');
    }

    throw error;
  }
}