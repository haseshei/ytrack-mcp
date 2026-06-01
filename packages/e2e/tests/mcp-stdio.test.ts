/**
 * E2E: MCP stdio transport
 *
 * Spawns the compiled server binary via StdioClientTransport and exercises
 * the full MCP protocol over stdio. Requires a live YouTrack instance.
 *
 * Environment:
 *   YT_BASE    YouTrack base URL
 *   YT_TOKEN   YouTrack permanent token
 *   YT_PROJECT Short name of the test project (default: CI)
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

  it('getCurrentUser returns authenticated user', async () => {
    const result = await client.callTool({
      name: 'manageProjects',
      arguments: { action: 'currentUser' },
    });
    expect(result.isError).toBeFalsy();
    const text = (result.content as Array<{ text: string }>)[0].text;
    const parsed = JSON.parse(text);
    expect(parsed.login).toBeTruthy();
  });

  it('lists projects and finds the test project', async () => {
    const result = await client.callTool({
      name: 'manageProjects',
      arguments: { action: 'list' },
    });
    expect(result.isError).toBeFalsy();
    const text = (result.content as Array<{ text: string }>)[0].text;
    const projects = JSON.parse(text);
    expect(Array.isArray(projects)).toBe(true);
    const found = projects.find((p: any) => p.shortName === YT_PROJECT);
    expect(found, `Project "${YT_PROJECT}" not found`).toBeDefined();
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
    const created = JSON.parse((createResult.content as Array<{ text: string }>)[0].text);
    expect(created.id).toBeTruthy();

    const getResult = await client.callTool({
      name: 'manageIssues',
      arguments: { action: 'get', id: created.id },
    });
    expect(getResult.isError).toBeFalsy();
    const fetched = JSON.parse((getResult.content as Array<{ text: string }>)[0].text);
    expect(fetched.id).toBe(created.id);
    expect(fetched.summary).toBe('[e2e] stdio transport test');
  });

  it('searches for issues', async () => {
    const result = await client.callTool({
      name: 'manageIssues',
      arguments: {
        action: 'search',
        query: `project: ${YT_PROJECT}`,
        top: 5,
      },
    });
    expect(result.isError).toBeFalsy();
    const issues = JSON.parse((result.content as Array<{ text: string }>)[0].text);
    expect(Array.isArray(issues)).toBe(true);
  });

  it('returns a structured error for invalid tool input', async () => {
    const result = await client.callTool({
      name: 'manageIssues',
      // missing required `action`
      arguments: { project: YT_PROJECT },
    });
    expect(result.isError).toBe(true);
  });
});
