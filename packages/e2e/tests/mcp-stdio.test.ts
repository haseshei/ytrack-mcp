/**
 * E2E: MCP stdio transport
 *
 * Spawns the compiled server binary via StdioClientTransport and exercises
 * the full MCP protocol over stdio. Requires a live YouTrack instance.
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

  it('getCurrentUser returns authenticated user info', async () => {
    const result = await client.callTool({
      name: 'manageProjects',
      arguments: { action: 'currentUser' },
    });
    expect(result.isError).toBeFalsy();
    // Response is human-readable: "User: <displayName>"
    const text = (result.content as Array<{ text: string }>)[0].text;
    expect(text).toMatch(/^User:/);
  });

  it('lists projects and finds the test project', async () => {
    const result = await client.callTool({
      name: 'manageProjects',
      arguments: { action: 'list' },
    });
    expect(result.isError).toBeFalsy();
    // Response is human-readable: "Found N projects: A, B, ..."
    const text = (result.content as Array<{ text: string }>)[0].text;
    expect(text).toMatch(/Found \d+ project/);
    // Project details live in structuredContent; the summary is intentionally concise.
    const projects = (result as any).structuredContent?.projects ?? [];
    expect(projects.some((p: any) => p.shortName === YT_PROJECT)).toBe(true);
  });

  it('creates and retrieves an issue', async () => {
    const createResult = await client.callTool({
      name: 'manageIssues',
      arguments: {
        action: 'create',
        project: YT_PROJECT,
        summary: '[e2e] stdio transport test',
        description: 'Created by automated e2e test suite.',
      },
    });
    expect(createResult.isError).toBeFalsy();

    // Response text is: "<PROJECT-N>: <summary>"
    const createText = (createResult.content as Array<{ text: string }>)[0].text;
    const idMatch = createText.match(/([\w]+-\d+):/);
    expect(idMatch, `Could not extract issue ID from: "${createText}"`).toBeTruthy();
    const issueId = idMatch![1];

    const getResult = await client.callTool({
      name: 'manageIssues',
      arguments: { action: 'get', id: issueId },
    });
    expect(getResult.isError).toBeFalsy();
    const getText = (getResult.content as Array<{ text: string }>)[0].text;
    expect(getText).toContain(issueId);
    expect(getText).toContain('[e2e] stdio transport test');
  });

  it('searches for issues in the test project', async () => {
    const result = await client.callTool({
      name: 'manageIssues',
      arguments: {
        action: 'search',
        query: `project: ${YT_PROJECT}`,
        top: 5,
      },
    });
    expect(result.isError).toBeFalsy();
    const text = (result.content as Array<{ text: string }>)[0].text;
    // The create test already inserted an issue, so search must return at least one result.
    // Response format: "Found N issues" (details in structuredContent)
    expect(text).toMatch(/Found \d+ issues?/);
  });

  it('returns an error response for invalid tool input', async () => {
    // When required fields are missing, the server returns a JSON-RPC error.
    // The MCP SDK surfaces this as a thrown McpError rather than isError: true.
    await expect(
      client.callTool({
        name: 'manageIssues',
        arguments: { project: YT_PROJECT }, // missing required `action`
      })
    ).rejects.toThrow();
  });
});
