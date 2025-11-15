// Issue management operations

import { getYouTrackClient } from "./client.js";
import { YouTrackQueryBuilder } from "./query-builder.js";
import { YouTrackIssue, BulkUpdateInput, BulkUpdateResult } from "./types.js";

const client = () => getYouTrackClient();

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
  const fields = client().getStandardFields('issue');
  const issues = await client().request(`/api/issues?fields=${fields}&query=${encodeURIComponent(query)}`);
  return issues.map((issue: any) => client().transformIssue(issue));
}

export async function getIssue(id: string): Promise<YouTrackIssue> {
  const fields = client().getStandardFields('issue');
  const issue = await client().request(`/api/issues/${encodeURIComponent(id)}?fields=${fields}`);
  return client().transformIssue(issue);
}

export async function createIssue(
  projectKey: string, 
  summary: string, 
  description?: string, 
  fields?: Record<string, any>
): Promise<YouTrackIssue> {
  const projectId = await findProjectByKey(projectKey);
  const body: any = { project: { id: projectId }, summary };
  
  if (description) body.description = description;
  if (fields) body.customFields = client().transformCustomFields(fields);
  
  const responseFields = client().getStandardFields('issue');
  const issue = await client().request(`/api/issues?fields=${responseFields}`, { 
    method: "POST", 
    body 
  });
  return client().transformIssue(issue);
}

export async function updateIssue(id: string, fields: Record<string, any>): Promise<YouTrackIssue> {
  // Separate standard fields from custom fields
  const standardFields: Record<string, any> = {};
  const customFieldsInput: Record<string, any> = {};
  
  for (const [key, value] of Object.entries(fields)) {
    // Normalize to lowercase for standard field check
    const normalizedKey = key.toLowerCase();
    
    if (STANDARD_ISSUE_FIELDS.includes(normalizedKey)) {
      // Use normalized (lowercase) key for standard fields
      standardFields[normalizedKey] = value;
    } else {
      // Preserve original capitalization for custom fields
      customFieldsInput[key] = value;
    }
  }
  
  // Build request body with standard fields at root level
  const body: any = { ...standardFields };
  
  // Only add customFields array if there are custom fields to update
  if (Object.keys(customFieldsInput).length > 0) {
    body.customFields = client().transformCustomFields(customFieldsInput);
  }
  
  const responseFields = client().getStandardFields('issue');
  const issue = await client().request(
    `/api/issues/${encodeURIComponent(id)}?fields=${responseFields}`, 
    { method: "POST", body }
  );
  return client().transformIssue(issue);
}

export async function deleteIssue(id: string): Promise<void> {
  await client().request(`/api/issues/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function bulkUpdateIssues(input: BulkUpdateInput): Promise<BulkUpdateResult> {
  // Normalize input to per-issue format
  const updates = 'updates' in input 
    ? input.updates 
    : input.issueIds.map(issueId => ({ issueId, fields: input.fields }));
  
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
    }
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
}

// Advanced search operations using query builder
export async function getRecentIssues(top: number = 50, days: number = 7): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.recent(days).limit(top).build();
  const fields = client().getStandardFields('issue');
  const issues = await client().request(
    `/api/issues?fields=${fields}&query=${encodeURIComponent(query)}&orderBy=${orderBy}&top=${top}`
  );
  return issues.map((issue: any) => client().transformIssue(issue));
}

export async function getMyIssues(top: number = 50): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.myIssues().limit(top).build();
  const fields = client().getStandardFields('issue');
  const issues = await client().request(
    `/api/issues?fields=${fields}&query=${encodeURIComponent(query)}&orderBy=${orderBy}&top=${top}`
  );
  return issues.map((issue: any) => client().transformIssue(issue));
}

export async function getIssuesByProject(projectKey: string, top: number = 50): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.projectIssues(projectKey).limit(top).build();
  const fields = client().getStandardFields('issue');
  const issues = await client().request(
    `/api/issues?fields=${fields}&query=${encodeURIComponent(query)}&orderBy=${orderBy}&top=${top}`
  );
  return issues.map((issue: any) => client().transformIssue(issue));
}

export async function getIssuesByState(projectKey: string, state: string, top: number = 50): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.projectIssues(projectKey)
    .withState(state)
    .limit(top)
    .build();
  const fields = client().getStandardFields('issue');
  const issues = await client().request(
    `/api/issues?fields=${fields}&query=${encodeURIComponent(query)}&orderBy=${orderBy}&top=${top}`
  );
  return issues.map((issue: any) => client().transformIssue(issue));
}

export async function getUnresolvedIssues(projectKey?: string, top: number = 50): Promise<YouTrackIssue[]> {
  const builder = new YouTrackQueryBuilder().unresolved().limit(top).orderBy('updated');
  if (projectKey) builder.inProject(projectKey);
  
  const { query, orderBy } = builder.build();
  const fields = client().getStandardFields('issue');
  const issues = await client().request(
    `/api/issues?fields=${fields}&query=${encodeURIComponent(query)}&orderBy=${orderBy}&top=${top}`
  );
  return issues.map((issue: any) => client().transformIssue(issue));
}

export async function getIssuesByAssignee(assigneeLogin: string, top: number = 50): Promise<YouTrackIssue[]> {
  const { query, orderBy } = new YouTrackQueryBuilder()
    .assignedTo(assigneeLogin)
    .limit(top)
    .orderBy('updated')
    .build();
  const fields = client().getStandardFields('issue');
  const issues = await client().request(
    `/api/issues?fields=${fields}&query=${encodeURIComponent(query)}&orderBy=${orderBy}&top=${top}`
  );
  return issues.map((issue: any) => client().transformIssue(issue));
}

export async function getOverdueIssues(projectKey?: string, top: number = 50): Promise<YouTrackIssue[]> {
  const { query, orderBy } = YouTrackQueryBuilder.overdueIssues(projectKey).limit(top).build();
  const fields = client().getStandardFields('issue');
  const issues = await client().request(
    `/api/issues?fields=${fields}&query=${encodeURIComponent(query)}&orderBy=${orderBy}&top=${top}`
  );
  return issues.map((issue: any) => client().transformIssue(issue));
}

// Helper function
async function findProjectByKey(shortName: string): Promise<string> {
  const data = await client().request(`/api/admin/projects?fields=id,shortName&query=${encodeURIComponent(shortName)}`);
  const match = (data || []).find((p: any) => p.shortName === shortName) || data?.[0];
  if (!match) throw new Error(`Project not found for key ${shortName}`);
  return match.id;
}