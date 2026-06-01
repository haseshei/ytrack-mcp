/**
 * E2E: MCP HTTP transport
 *
 * Starts the server in HTTP mode, exercises the MCP protocol over HTTP POST,
 * and verifies the health endpoint. Requires a live YouTrack instance.
 *
 * Environment:
 *   YT_BASE    YouTrack base URL
 *   YT_TOKEN   YouTrack permanent token
 *   YT_PROJECT Short name of an existing test project (default: CI)
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ChildProcess, spawn } from 'child_process';
import { fetch } from 'undici';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_BIN = resolve(__dirname, '../../server/dist/mcp-multi-transport-server.js');

const YT_BASE = process.env.YT_BASE;
const YT_TOKEN = process.env.YT_TOKEN;
const YT_PROJECT = process.env.YT_PROJECT ?? 'CI';
const HTTP_PORT = 13337;

const skip = !YT_BASE || !YT_TOKEN;

let server: ChildProcess;
const BASE_URL = `http://localhost:${HTTP_PORT}`;

async function mcpCall(method: string, params: object = {}) {
  const res = await fetch(`${BASE_URL}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return res.json() as Promise<any>;
}

async function waitForHttp(maxMs = 20000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${BASE_URL}/health`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`HTTP server did not start within ${maxMs}ms`);
}

describe.skipIf(skip)('MCP HTTP transport (e2e)', () => {
  beforeAll(async () => {
    server = spawn('node', [SERVER_BIN], {
      env: {
        ...process.env,
        YT_BASE: YT_BASE!,
        YT_TOKEN: YT_TOKEN!,
        STDIO_ENABLED: 'false',
        HTTP_ENABLED: 'true',
        HTTP_PORT: String(HTTP_PORT),
        LOG_LEVEL: 'ERROR',
      },
      stdio: 'ignore',
    });
    await waitForHttp();
  }, 30000);

  afterAll(
    () =>
      new Promise<void>(resolve => {
        if (!server) return resolve();
        server.once('exit', resolve);
        server.kill();
      })
  );

  it('health endpoint returns ok', async () => {
    const res = await fetch(`${BASE_URL}/health`);
    expect(res.ok).toBe(true);
    const body = await res.json() as any;
    expect(body.status).toMatch(/ok|healthy/);
  });

  it('tools/list returns 6 consolidated tools', async () => {
    const resp = await mcpCall('tools/list');
    expect(resp.error).toBeUndefined();
    const names = resp.result.tools.map((t: any) => t.name).sort();
    expect(names).toEqual([
      'bulkIssues',
      'manageArticles',
      'manageComments',
      'manageIssues',
      'manageProjects',
      'manageWorkItems',
    ]);
  });

  it('tools/call getCurrentUser returns authenticated user info', async () => {
    const resp = await mcpCall('tools/call', {
      name: 'manageProjects',
      arguments: { action: 'currentUser' },
    });
    expect(resp.error).toBeUndefined();
    expect(resp.result.isError).toBeFalsy();
    // Response is human-readable: "User: <displayName>"
    expect(resp.result.content[0].text).toMatch(/^User:/);
  });

  it('tools/call manageIssues create+get round-trips', async () => {
    const createResp = await mcpCall('tools/call', {
      name: 'manageIssues',
      arguments: {
        action: 'create',
        project: YT_PROJECT,
        summary: '[e2e] http transport test',
      },
    });
    expect(createResp.error).toBeUndefined();
    expect(createResp.result.isError).toBeFalsy();

    // Response text: "Issue <PROJECT-N>: <summary> (<state>)"
    const createText = createResp.result.content[0].text as string;
    const idMatch = createText.match(/Issue ([\w]+-\d+):/);
    expect(idMatch, `Could not extract issue ID from: "${createText}"`).toBeTruthy();
    const issueId = idMatch![1];

    const getResp = await mcpCall('tools/call', {
      name: 'manageIssues',
      arguments: { action: 'get', id: issueId },
    });
    expect(getResp.error).toBeUndefined();
    expect(getResp.result.content[0].text).toContain('[e2e] http transport test');
  });

  it('returns JSON-RPC parse error (-32700) for malformed input', async () => {
    const res = await fetch(`${BASE_URL}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'this is not json',
      signal: AbortSignal.timeout(5000),
    });
    const body = await res.json() as any;
    expect(body.error?.code).toBe(-32700);
    expect(body.id).toBeNull();
  });
});
