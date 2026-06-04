/**
 * E2E: MCP stdio transport — comprehensive tool coverage
 *
 * Spawns the compiled server binary via StdioClientTransport and exercises
 * every tool and action over stdio. Tests are ordered within each describe
 * block; shared state (issue IDs, comment IDs, etc.) is passed between tests
 * via module-level variables populated by create/add tests.
 *
 * Requires a live YouTrack instance.
 *
 * Environment:
 *   YT_BASE    YouTrack base URL
 *   YT_TOKEN   YouTrack permanent token
 *   YT_PROJECT Short name of an existing test project (default: CI)
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_BIN = resolve(__dirname, '../../server/dist/mcp-multi-transport-server.js');

const YT_BASE = process.env.YT_BASE;
const YT_TOKEN = process.env.YT_TOKEN;
const YT_PROJECT = process.env.YT_PROJECT ?? 'CI';

const skip = !YT_BASE || !YT_TOKEN;

let client: Client;
let transport: StdioClientTransport;

// Shared state across describe blocks — populated by create/add tests
let sharedIssueId: string;
let sharedCommentId: string;
let sharedWorkItemId: string;
let sharedArticleId: string;

function text(result: Awaited<ReturnType<Client['callTool']>>): string {
  return (result.content as Array<{ text: string }>)[0]!.text;
}

function sc(result: Awaited<ReturnType<Client['callTool']>>): any {
  return (result as any).structuredContent;
}

describe.skipIf(skip)('MCP stdio transport (e2e)', () => {
  beforeAll(async () => {
    transport = new StdioClientTransport({
      command: 'node',
      args: [SERVER_BIN],
      env: {
        ...process.env,
        YT_BASE: YT_BASE!,
        YT_TOKEN: YT_TOKEN!,
        STDIO_ENABLED: 'true',
        HTTP_ENABLED: 'false',
        LOG_LEVEL: 'ERROR',
      },
    });
    client = new Client({ name: 'e2e-test', version: '1.0.0' });
    await client.connect(transport);
  }, 30000);

  afterAll(async () => {
    await client?.close();
    await transport?.close();
  });

  // ── Protocol ────────────────────────────────────────────────────────────────

  describe('protocol', () => {
    it('lists the 6 consolidated tools', async () => {
      const { tools } = await client.listTools();
      const names = tools.map(t => t.name).sort();
      expect(names).toEqual([
        'bulkIssues',
        'manageArticles',
        'manageComments',
        'manageIssues',
        'manageProjects',
        'manageWorkItems',
      ]);
    });

    it('all tools have a description and input schema', async () => {
      const { tools } = await client.listTools();
      for (const tool of tools) {
        expect(tool.description, `${tool.name} missing description`).toBeTruthy();
        expect(tool.inputSchema, `${tool.name} missing inputSchema`).toBeDefined();
      }
    });

    it('throws on missing required action field', async () => {
      await expect(
        client.callTool({ name: 'manageIssues', arguments: { project: YT_PROJECT } })
      ).rejects.toThrow();
    });
  });

  // ── manageProjects ──────────────────────────────────────────────────────────

  describe('manageProjects', () => {
    it('currentUser returns authenticated user info', async () => {
      const result = await client.callTool({
        name: 'manageProjects',
        arguments: { action: 'currentUser' },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toMatch(/^User:/);
    });

    it('list finds the test project', async () => {
      const result = await client.callTool({
        name: 'manageProjects',
        arguments: { action: 'list' },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toMatch(/Found \d+ project/);
      const projects: any[] = sc(result)?.projects ?? [];
      expect(projects.some((p: any) => p.shortName === YT_PROJECT)).toBe(true);
    });

    it('get returns project details with states', async () => {
      const result = await client.callTool({
        name: 'manageProjects',
        arguments: { action: 'get', projectKey: YT_PROJECT, includeStates: true },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toMatch(new RegExp(YT_PROJECT));
    });

    it('assessCapabilities returns project configuration', async () => {
      const result = await client.callTool({
        name: 'manageProjects',
        arguments: { action: 'assessCapabilities', projectKey: YT_PROJECT },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toBeTruthy();
    });

    it('getFieldValues returns valid values for Priority field', async () => {
      const result = await client.callTool({
        name: 'manageProjects',
        arguments: { action: 'getFieldValues', projectKey: YT_PROJECT, fieldName: 'Priority' },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toBeTruthy();
    });

    it('userSearch finds at least the current user', async () => {
      // Get current user login first
      const meResult = await client.callTool({
        name: 'manageProjects',
        arguments: { action: 'currentUser' },
      });
      const meText = text(meResult);
      // "User: Full Name" — extract first word of the name to use as query
      const namePart = meText.replace(/^User:\s*/, '').split(/\s+/)[0];

      const result = await client.callTool({
        name: 'manageProjects',
        arguments: { action: 'userSearch', query: namePart, top: 5 },
      });
      expect(result.isError).toBeFalsy();
      const users: any[] = sc(result)?.users ?? [];
      expect(users.length).toBeGreaterThan(0);
      expect(users[0]).toHaveProperty('login');
    });

    it('checkPermissions returns roles or graceful degradation', async () => {
      const result = await client.callTool({
        name: 'manageProjects',
        arguments: { action: 'checkPermissions', project: YT_PROJECT },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toBeTruthy();
      // Either roles are returned or admin access is denied — both are valid
      // structuredContent may be nested depending on how the registry wraps the response
      const structured = sc(result)?.structuredContent ?? sc(result);
      expect(structured).toHaveProperty('project');
    });

    it('savedSearches returns list without error', async () => {
      const result = await client.callTool({
        name: 'manageProjects',
        arguments: { action: 'savedSearches', top: 10 },
      });
      expect(result.isError).toBeFalsy();
      const searches: any[] = sc(result)?.savedSearches ?? [];
      expect(Array.isArray(searches)).toBe(true);
    });
  });

  // ── manageIssues ────────────────────────────────────────────────────────────

  describe('manageIssues', () => {
    it('create — creates a test issue and saves its ID', async () => {
      const result = await client.callTool({
        name: 'manageIssues',
        arguments: {
          action: 'create',
          project: YT_PROJECT,
          summary: '[e2e] comprehensive stdio test',
          description: 'Created by automated e2e test suite.',
        },
      });
      expect(result.isError).toBeFalsy();
      const match = text(result).match(/([\w]+-\d+):/);
      expect(match, `Could not extract issue ID from: "${text(result)}"`).toBeTruthy();
      sharedIssueId = match![1]!;
    });

    it('get — retrieves the created issue', async () => {
      const result = await client.callTool({
        name: 'manageIssues',
        arguments: { action: 'get', id: sharedIssueId },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toContain(sharedIssueId);
      expect(text(result)).toContain('[e2e] comprehensive stdio test');
    });

    it('update — updates the issue summary', async () => {
      const result = await client.callTool({
        name: 'manageIssues',
        arguments: {
          action: 'update',
          id: sharedIssueId,
          summary: '[e2e] comprehensive stdio test (updated)',
        },
      });
      expect(result.isError).toBeFalsy();
    });

    it('search — finds issues in the test project', async () => {
      const result = await client.callTool({
        name: 'manageIssues',
        arguments: { action: 'search', query: `project: ${YT_PROJECT}`, top: 5 },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toMatch(/Found \d+ issues?/);
    });

    it('link — creates a second issue and links them', async () => {
      const second = await client.callTool({
        name: 'manageIssues',
        arguments: {
          action: 'create',
          project: YT_PROJECT,
          summary: '[e2e] link target issue',
        },
      });
      expect(second.isError).toBeFalsy();
      const match = text(second).match(/([\w]+-\d+):/);
      expect(match).toBeTruthy();
      const targetId = match![1]!;

      const result = await client.callTool({
        name: 'manageIssues',
        arguments: {
          action: 'link',
          links: [{ from: sharedIssueId, to: targetId, type: 'Relates' }],
        },
      });
      expect(result.isError).toBeFalsy();

      // Clean up the link-target issue
      await client.callTool({
        name: 'manageIssues',
        arguments: { action: 'delete', id: targetId },
      });
    });

    it('getHistory — returns activity stream with at least the creation event', async () => {
      const result = await client.callTool({
        name: 'manageIssues',
        arguments: { action: 'getHistory', id: sharedIssueId, top: 10 },
      });
      expect(result.isError).toBeFalsy();
      // History text lives in structuredContent.content[0].text (wrapped by generateSummary)
      const historyText: string = sc(result)?.content?.[0]?.text ?? text(result);
      expect(historyText).toMatch(/History for/);
      const activities: any[] = sc(result)?.activities ?? sc(result)?.content ?? [];
      expect(activities.length).toBeGreaterThan(0);
    });

    it('delete — deletes a throwaway issue', async () => {
      const created = await client.callTool({
        name: 'manageIssues',
        arguments: {
          action: 'create',
          project: YT_PROJECT,
          summary: '[e2e] delete-me issue',
        },
      });
      const match = text(created).match(/([\w]+-\d+):/);
      const throwawayId = match![1]!;

      const result = await client.callTool({
        name: 'manageIssues',
        arguments: { action: 'delete', id: throwawayId },
      });
      expect(result.isError).toBeFalsy();
      // Delete confirmation may be in sc.value or in the text
      const confirmation = sc(result)?.value ?? text(result);
      expect(confirmation).toContain(throwawayId);
    });
  });

  // ── manageComments ──────────────────────────────────────────────────────────

  describe('manageComments', () => {
    it('add — adds a comment to the shared issue', async () => {
      const result = await client.callTool({
        name: 'manageComments',
        arguments: {
          action: 'add',
          issueId: sharedIssueId,
          text: '[e2e] test comment',
        },
      });
      expect(result.isError).toBeFalsy();
      const comments: any[] = sc(result)?.comments ?? [];
      // Some versions return the comment in structuredContent; others just confirm
      if (comments.length > 0) {
        sharedCommentId = comments[0]!.id;
      }
    });

    it('get — lists comments and finds the added one', async () => {
      const result = await client.callTool({
        name: 'manageComments',
        arguments: { action: 'get', issueId: sharedIssueId },
      });
      expect(result.isError).toBeFalsy();
      const comments: any[] = sc(result)?.comments ?? [];
      expect(comments.length).toBeGreaterThan(0);
      if (!sharedCommentId) {
        sharedCommentId = comments[0]!.id;
      }
      expect(comments.some((c: any) => c.text?.includes('[e2e] test comment')
        || c.id === sharedCommentId)).toBe(true);
    });

    it('update — updates the comment text', async () => {
      const result = await client.callTool({
        name: 'manageComments',
        arguments: {
          action: 'update',
          issueId: sharedIssueId,
          commentId: sharedCommentId,
          text: '[e2e] test comment (updated)',
        },
      });
      expect(result.isError).toBeFalsy();
    });

    it('delete — deletes the comment', async () => {
      const result = await client.callTool({
        name: 'manageComments',
        arguments: {
          action: 'delete',
          issueId: sharedIssueId,
          commentId: sharedCommentId,
        },
      });
      expect(result.isError).toBeFalsy();
    });
  });

  // ── manageWorkItems ─────────────────────────────────────────────────────────

  describe('manageWorkItems', () => {
    // Work item operations require Time Tracking to be enabled on the project.
    // If the server returns 403, we skip the dependent tests rather than failing.
    let workItemsEnabled = true;

    it('add — logs 60 minutes on the shared issue', async () => {
      const result = await client.callTool({
        name: 'manageWorkItems',
        arguments: {
          action: 'add',
          issueId: sharedIssueId,
          minutes: 60,
          description: '[e2e] test work item',
        },
      });
      if (result.isError && text(result).includes('403')) {
        workItemsEnabled = false;
        return; // Time tracking not enabled — skip dependent tests
      }
      expect(result.isError).toBeFalsy();
    });

    it('get — lists work items and saves the ID', async () => {
      if (!workItemsEnabled) return;
      const result = await client.callTool({
        name: 'manageWorkItems',
        arguments: { action: 'get', issueId: sharedIssueId },
      });
      expect(result.isError).toBeFalsy();
      const items: any[] = sc(result)?.workItems ?? [];
      expect(items.length).toBeGreaterThan(0);
      sharedWorkItemId = items[0]!.id;
    });

    it('update — changes the work item duration', async () => {
      if (!workItemsEnabled || !sharedWorkItemId) return;
      const result = await client.callTool({
        name: 'manageWorkItems',
        arguments: {
          action: 'update',
          issueId: sharedIssueId,
          workItemId: sharedWorkItemId,
          minutes: 90,
        },
      });
      expect(result.isError).toBeFalsy();
    });

    it('total — returns aggregated work time for the issue', async () => {
      const result = await client.callTool({
        name: 'manageWorkItems',
        arguments: { action: 'total', issueId: sharedIssueId },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toBeTruthy();
    });

    it('delete — removes the work item', async () => {
      if (!workItemsEnabled || !sharedWorkItemId) return;
      const result = await client.callTool({
        name: 'manageWorkItems',
        arguments: {
          action: 'delete',
          issueId: sharedIssueId,
          workItemId: sharedWorkItemId,
        },
      });
      expect(result.isError).toBeFalsy();
    });
  });

  // ── manageArticles ──────────────────────────────────────────────────────────

  describe('manageArticles', () => {
    it('create — creates a test article', async () => {
      const result = await client.callTool({
        name: 'manageArticles',
        arguments: {
          action: 'create',
          projectKey: YT_PROJECT,
          summary: '[e2e] test article',
          content: 'Created by automated e2e test suite.',
        },
      });
      expect(result.isError).toBeFalsy();
      // SC shape: { article: { idReadable, id, ... } }
      sharedArticleId = sc(result)?.article?.idReadable ?? sc(result)?.article?.id;
      if (!sharedArticleId) {
        const match = text(result).match(/([A-Z]+-[A-Z]+-\d+)/);
        if (match) sharedArticleId = match[1]!;
      }
      expect(sharedArticleId).toBeTruthy();
    });

    it('get — retrieves the created article', async () => {
      const result = await client.callTool({
        name: 'manageArticles',
        arguments: { action: 'get', articleId: sharedArticleId },
      });
      expect(result.isError).toBeFalsy();
      expect(text(result)).toContain('[e2e] test article');
    });

    it('list — lists articles in the test project', async () => {
      const result = await client.callTool({
        name: 'manageArticles',
        arguments: { action: 'list', projectKey: YT_PROJECT, top: 10 },
      });
      expect(result.isError).toBeFalsy();
      const articles: any[] = sc(result)?.articles ?? [];
      expect(articles.some((a: any) => a.id === sharedArticleId
        || a.summary?.includes('[e2e] test article'))).toBe(true);
    });

    it('update — appends content to the article', async () => {
      const result = await client.callTool({
        name: 'manageArticles',
        arguments: {
          action: 'appendContent',
          articleId: sharedArticleId,
          content: '\n\nAppended by e2e test.',
        },
      });
      expect(result.isError).toBeFalsy();
    });

    it('listTags — returns article tags without error', async () => {
      const result = await client.callTool({
        name: 'manageArticles',
        arguments: { action: 'listTags', projectKey: YT_PROJECT },
      });
      expect(result.isError).toBeFalsy();
    });

    it('delete — deletes the test article', async () => {
      const result = await client.callTool({
        name: 'manageArticles',
        arguments: { action: 'delete', articleId: sharedArticleId },
      });
      expect(result.isError).toBeFalsy();
    });
  });

  // ── bulkIssues ──────────────────────────────────────────────────────────────

  describe('bulkIssues', () => {
    it('create — bulk-creates 3 issues and returns their IDs', async () => {
      const result = await client.callTool({
        name: 'bulkIssues',
        arguments: {
          action: 'create',
          project: YT_PROJECT,
          issues: [
            { summary: '[e2e] bulk issue 1' },
            { summary: '[e2e] bulk issue 2' },
            { summary: '[e2e] bulk issue 3' },
          ],
        },
      });
      expect(result.isError).toBeFalsy();
      const issues: any[] = sc(result)?.created ?? [];
      expect(issues.length).toBe(3);
      expect(issues.every((i: any) => i.idReadable || i.id)).toBe(true);

      // Clean up
      for (const issue of issues) {
        const id = issue.idReadable ?? issue.id;
        if (id) {
          await client.callTool({
            name: 'manageIssues',
            arguments: { action: 'delete', id },
          }).catch(() => { /* best-effort */ });
        }
      }
    });

    it('update — bulk-updates issues in the test project', async () => {
      const bulkCreate = await client.callTool({
        name: 'bulkIssues',
        arguments: {
          action: 'create',
          project: YT_PROJECT,
          issues: [
            { summary: '[e2e] bulk-update target 1' },
            { summary: '[e2e] bulk-update target 2' },
          ],
        },
      });
      expect(bulkCreate.isError).toBeFalsy();
      const created: any[] = sc(bulkCreate)?.created ?? [];
      const ids = created.map((i: any) => i.idReadable ?? i.id).filter(Boolean);
      expect(ids.length).toBeGreaterThanOrEqual(2);

      const result = await client.callTool({
        name: 'bulkIssues',
        arguments: {
          action: 'update',
          issueIds: ids,
          mode: 'uniform',
          updateFields: [{ name: 'Priority', value: 'Normal' }],
        },
      });
      expect(result.isError).toBeFalsy();

      // Clean up
      for (const id of ids) {
        await client.callTool({
          name: 'manageIssues',
          arguments: { action: 'delete', id },
        }).catch(() => { /* best-effort */ });
      }
    });
  });

  // ── Cleanup ─────────────────────────────────────────────────────────────────

  describe('cleanup', () => {
    it('deletes the shared test issue', async () => {
      if (!sharedIssueId) return;
      const result = await client.callTool({
        name: 'manageIssues',
        arguments: { action: 'delete', id: sharedIssueId },
      });
      expect(result.isError).toBeFalsy();
    });
  });
});
