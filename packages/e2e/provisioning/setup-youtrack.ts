#!/usr/bin/env node
/**
 * Bootstrap a fresh YouTrack Docker instance for CI/CD e2e testing.
 *
 * Usage:
 *   YT_BASE=http://localhost:8080 YT_CONTAINER=youtrack npx tsx provisioning/setup-youtrack.ts
 *
 * Outputs KEY=VALUE lines (suitable for `>> $GITHUB_ENV`) with:
 *   YT_BASE, YT_TOKEN, YT_PROJECT
 *
 * Prerequisites:
 *   - YouTrack container is running and accessible at YT_BASE
 *   - Docker CLI is available (for reading master token from container)
 *
 * If YT_TOKEN is already set in the environment (e.g. local dev), skips
 * Hub bootstrapping and only ensures the test project exists.
 */

import { execSync } from 'child_process';
import { fetch } from 'undici';

const BASE = (process.env.YT_BASE ?? 'http://localhost:8080').replace(/\/$/, '');
const CONTAINER = process.env.YT_CONTAINER ?? 'youtrack';
const ADMIN_LOGIN = 'admin';
const ADMIN_NAME = 'CI Admin';
const ADMIN_PASSWORD = process.env.YT_ADMIN_PASSWORD ?? 'YouTrack_CI_2024!';
const PROJECT_SHORT = process.env.YT_PROJECT ?? 'CI';
const PROJECT_NAME = process.env.YT_PROJECT_NAME ?? 'CI Test';

// ── helpers ──────────────────────────────────────────────────────────────────

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitForReady(maxMs = 300_000) {
  const deadline = Date.now() + maxMs;
  let last: string | undefined;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${BASE}/api/config`, { signal: AbortSignal.timeout(5000) });
      if (r.status < 500) return;
    } catch (e: any) {
      last = e.message;
    }
    await sleep(3000);
    process.stderr.write('.');
  }
  throw new Error(`YouTrack did not become ready within ${maxMs / 1000}s. Last error: ${last}`);
}

async function hubRequest<T = any>(
  path: string,
  token: string,
  options: { method?: string; body?: object } = {}
): Promise<T> {
  const res = await fetch(`${BASE}/hub/api/rest${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Hub ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Hub API ${options.method ?? 'GET'} ${path} → ${res.status}: ${text}`);
  return JSON.parse(text) as T;
}

async function ytRequest<T = any>(
  path: string,
  token: string,
  options: { method?: string; body?: object } = {}
): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`YouTrack API ${options.method ?? 'GET'} ${path} → ${res.status}: ${text}`);
  return JSON.parse(text) as T;
}

// ── Hub bootstrapping ─────────────────────────────────────────────────────────

function readMasterToken(): string {
  try {
    return execSync(
      `docker exec ${CONTAINER} cat /opt/youtrack/conf/internal/services/hub/masterToken`,
      { timeout: 10000 }
    ).toString().trim();
  } catch (e: any) {
    throw new Error(
      `Could not read master token from container "${CONTAINER}". ` +
      `Make sure the container is running and docker CLI is available.\n${e.message}`
    );
  }
}

async function isHubSetupComplete(masterToken: string): Promise<boolean> {
  try {
    // If the Hub setup wizard is pending, the /users endpoint will return an error
    await hubRequest('/users/me?fields=id,login', masterToken);
    return true;
  } catch {
    return false;
  }
}

async function completeHubSetup(masterToken: string): Promise<void> {
  // Create the initial admin user via the Hub setup wizard API
  process.stderr.write('\nCompleting Hub setup wizard...\n');
  try {
    await hubRequest('/setup', masterToken, {
      method: 'POST',
      body: {
        login: ADMIN_LOGIN,
        name: ADMIN_NAME,
        password: ADMIN_PASSWORD,
        email: `${ADMIN_LOGIN}@localhost`,
      },
    });
    process.stderr.write('Hub setup complete.\n');
  } catch (e: any) {
    if (e.message.includes('already') || e.message.includes('400')) {
      process.stderr.write('Hub setup appears already complete, continuing...\n');
      return;
    }
    throw e;
  }
}

async function ensureAdminUser(masterToken: string): Promise<string> {
  // Try to find existing admin user
  type UsersResp = { users: Array<{ id: string; login: string }> };
  const resp = await hubRequest<UsersResp>(
    `/users?fields=id,login&query=${encodeURIComponent(ADMIN_LOGIN)}`,
    masterToken
  );

  if (resp.users?.length) {
    const existing = resp.users.find((u: any) => u.login === ADMIN_LOGIN);
    if (existing) {
      process.stderr.write(`Admin user "${ADMIN_LOGIN}" already exists (id=${existing.id}).\n`);
      return existing.id;
    }
  }

  // Create admin user
  process.stderr.write(`Creating admin user "${ADMIN_LOGIN}"...\n`);
  const created = await hubRequest<{ id: string }>('/users', masterToken, {
    method: 'POST',
    body: {
      login: ADMIN_LOGIN,
      name: ADMIN_NAME,
      password: ADMIN_PASSWORD,
      profile: { email: { email: `${ADMIN_LOGIN}@localhost` } },
    },
  });
  process.stderr.write(`Created admin user (id=${created.id}).\n`);
  return created.id;
}

async function findYouTrackServiceId(masterToken: string): Promise<string> {
  type ServicesResp = { services: Array<{ id: string; name: string; applicationName?: string }> };
  const resp = await hubRequest<ServicesResp>('/services?fields=id,name,applicationName', masterToken);
  const yt = resp.services?.find(
    (s: any) => s.applicationName === 'YouTrack' || s.name === 'YouTrack'
  );
  if (!yt) throw new Error(`Could not find YouTrack service in Hub. Available: ${JSON.stringify(resp.services?.map((s: any) => s.name))}`);
  return yt.id;
}

async function createPermanentToken(masterToken: string, userId: string, ytServiceId: string): Promise<string> {
  process.stderr.write('Creating permanent YouTrack token...\n');
  const resp = await hubRequest<{ token: string }>(`/users/${userId}/tokens`, masterToken, {
    method: 'POST',
    body: {
      name: 'ci-e2e-token',
      scope: [{ id: ytServiceId, type: 'Service' }],
    },
  });
  if (!resp.token) throw new Error(`Hub returned no token. Response: ${JSON.stringify(resp)}`);
  return resp.token;
}

// ── YouTrack project ──────────────────────────────────────────────────────────

async function ensureTestProject(ytToken: string): Promise<void> {
  // Try to fetch the project — if it exists we're done
  try {
    await ytRequest(`/admin/projects/${PROJECT_SHORT}?fields=id,shortName`, ytToken);
    process.stderr.write(`Project "${PROJECT_SHORT}" already exists.\n`);
    return;
  } catch (e: any) {
    if (!e.message.includes('404') && !e.message.includes('Not Found')) throw e;
  }

  // Get admin user id for leader field
  const me = await ytRequest<{ id: string; login: string }>('/users/me?fields=id,login', ytToken);

  process.stderr.write(`Creating project "${PROJECT_SHORT}"...\n`);
  await ytRequest('/admin/projects', ytToken, {
    method: 'POST',
    body: {
      name: PROJECT_NAME,
      shortName: PROJECT_SHORT,
      description: 'Automated CI/CD e2e test project',
      leader: { id: me.id },
    },
  });
  process.stderr.write(`Project "${PROJECT_SHORT}" created.\n`);
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  process.stderr.write(`Connecting to YouTrack at ${BASE}...\n`);
  await waitForReady();
  process.stderr.write('\nYouTrack is ready.\n');

  let ytToken = process.env.YT_TOKEN;

  if (!ytToken) {
    // Fresh instance — need to bootstrap via Hub API
    process.stderr.write('No YT_TOKEN set. Bootstrapping via Hub API...\n');
    const masterToken = readMasterToken();

    const setupComplete = await isHubSetupComplete(masterToken);
    if (!setupComplete) {
      await completeHubSetup(masterToken);
      // Allow a few seconds for setup to apply
      await sleep(3000);
    }

    const userId = await ensureAdminUser(masterToken);
    const ytServiceId = await findYouTrackServiceId(masterToken);
    ytToken = await createPermanentToken(masterToken, userId, ytServiceId);
    process.stderr.write('Permanent token created.\n');
  } else {
    process.stderr.write('Using existing YT_TOKEN from environment.\n');
  }

  await ensureTestProject(ytToken);

  // Output env vars for the CI environment
  console.log(`YT_BASE=${BASE}`);
  console.log(`YT_TOKEN=${ytToken}`);
  console.log(`YT_PROJECT=${PROJECT_SHORT}`);
}

main().catch(e => {
  process.stderr.write(`\nProvisioning failed: ${e.message}\n`);
  process.exit(1);
});
