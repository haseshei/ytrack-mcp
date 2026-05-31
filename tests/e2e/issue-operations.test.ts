/**
 * E2E: Issue CRUD operations
 *
 * Creates, reads, updates, and deletes a real YouTrack issue.
 * The test uses the first available project and cleans up after itself.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { skipWithoutServer, ytClient } from './helpers/server.js';
import { createIssue, getIssue, updateIssue } from '../../src/youtrack/issues.js';

describe.skipIf(skipWithoutServer)('Issue CRUD operations', () => {
  let projectKey: string;
  let createdIssueId: string;

  beforeAll(async () => {
    const client = ytClient();
    const projects = await client.request<any[]>(
      '/api/admin/projects?fields=id,shortName&$top=1'
    );
    if (!projects.length) throw new Error('No projects found in YouTrack instance');
    projectKey = projects[0].shortName;
  });

  afterAll(async () => {
    // Best-effort cleanup — delete the test issue if it was created
    if (createdIssueId) {
      try {
        const client = ytClient();
        await client.request(`/api/issues/${createdIssueId}`, { method: 'DELETE' });
      } catch {
        // Ignore cleanup errors — some YouTrack configs don't allow delete
      }
    }
  });

  it('should create an issue', async () => {
    const issue = await createIssue(
      projectKey,
      '[E2E Test] Automated test issue — safe to delete',
      'Created by the YouTrack MCP e2e test suite. This issue will be deleted automatically.'
    );

    expect(issue.idReadable).toMatch(new RegExp(`^${projectKey}-\\d+$`));
    expect(issue.summary).toContain('[E2E Test]');
    createdIssueId = issue.idReadable;
  });

  it('should read the created issue back', async () => {
    if (!createdIssueId) return; // depends on create test

    const issue = await getIssue(createdIssueId);
    expect(issue.idReadable).toBe(createdIssueId);
    expect(issue.summary).toContain('[E2E Test]');
  });

  it('should update the issue summary', async () => {
    if (!createdIssueId) return;

    const updated = await updateIssue(createdIssueId, {
      summary: '[E2E Test] Updated summary — safe to delete'
    });

    expect(updated.summary).toContain('Updated summary');
  });
});
