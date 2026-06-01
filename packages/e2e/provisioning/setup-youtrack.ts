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
 *   - Docker CLI is available (for reading wizard token from container)
 *
 * If YT_TOKEN is already set in the environment (e.g. local dev), skips
 * wizard setup and only ensures the test project exists.
 */

import { execSync } from 'child_process';
import { fetch } from 'undici';

const BASE = (process.env.YT_BASE ?? 'http://localhost:8080').replace(/\/$/, '');
const CONTAINER = process.env.YT_CONTAINER ?? 'youtrack';
const ADMIN_LOGIN = 'admin';
const ADMIN_PASSWORD = process.env.YT_ADMIN_PASSWORD ?? 'YouTrack_CI_2024!';
const PROJECT_SHORT = process.env.YT_PROJECT ?? 'CI';
const PROJECT_NAME = process.env.YT_PROJECT_NAME ?? 'CI Test';

// ── helpers ──────────────────────────────────────────────────────────────────

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function basicAuthHeader(): string {
  return 'Basic ' + Buffer.from(`${ADMIN_LOGIN}:${ADMIN_PASSWORD}`).toString('base64');
}

// ── wizard phase ──────────────────────────────────────────────────────────────

/**
 * Polls the container until the configuration wizard token file appears.
 * Returns the wizard token string.
 */
async function waitForWizardToken(maxMs = 300_000): Promise<string> {
  const WIZARD_TOKEN_PATH =
    '/opt/youtrack/conf/internal/services/configurationWizard/wizard_token.txt';
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    try {
      const token = execSync(`docker exec ${CONTAINER} cat ${WIZARD_TOKEN_PATH}`, {
        timeout: 5000,
      })
        .toString()
        .trim();
      if (token) return token;
    } catch {}
    await sleep(3000);
    process.stderr.write('.');
  }
  throw new Error(`YouTrack wizard token did not appear within ${maxMs / 1000}s`);
}

async function wizardGet<T = any>(path: string, wizardToken: string): Promise<T> {
  const url = `${BASE}/api/${path}?wizardToken=${encodeURIComponent(wizardToken)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Wizard GET ${path} → ${res.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text) as T;
}

async function wizardPost(path: string, wizardToken: string, body: object): Promise<any> {
  const url = `${BASE}/api/${path}?wizardToken=${encodeURIComponent(wizardToken)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Wizard POST ${path} → ${res.status}: ${text.slice(0, 200)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Waits until the wizard API is accepting requests (steps endpoint returns 200).
 */
async function waitForWizardApi(wizardToken: string, maxMs = 120_000): Promise<void> {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    try {
      await wizardGet('wizard/steps', wizardToken);
      return;
    } catch {}
    await sleep(2000);
    process.stderr.write('.');
  }
  throw new Error('Wizard API did not become available within 120s');
}

/**
 * Completes the YouTrack configuration wizard:
 *  1. Waits for wizard API to be ready
 *  2. Sets Hub settings (creates admin user with password) if not already done
 *  3. Triggers installation by calling wizard/wait/dump
 */
async function completeWizard(wizardToken: string): Promise<void> {
  process.stderr.write('\nWaiting for wizard API to be ready...\n');
  await waitForWizardApi(wizardToken);

  type Step = { id: string; completed: boolean };
  const steps = await wizardGet<Step[]>('wizard/steps', wizardToken);
  const hubStep = steps.find(s => s.id === 'hub-settings');

  if (!hubStep?.completed) {
    process.stderr.write('Configuring Hub settings (creates admin user)...\n');
    await wizardPost('wizard/hub-settings', wizardToken, {
      disableInternalHub: false,
      rootUser: ADMIN_LOGIN,
      rootPassword: ADMIN_PASSWORD,
      allowAnonymousAccess: false,
    });
    // Verify the step is now marked complete
    const updated = await wizardGet<Step[]>('wizard/steps', wizardToken);
    if (!updated.find(s => s.id === 'hub-settings')?.completed) {
      throw new Error('Hub-settings step did not complete after POST. Wizard API may not be fully ready.');
    }
  } else {
    process.stderr.write('Hub settings already configured.\n');
  }

  process.stderr.write('Triggering YouTrack installation...\n');
  await wizardPost('wizard/wait/dump', wizardToken, {});
  process.stderr.write('Installation triggered.\n');
}

// ── readiness wait ────────────────────────────────────────────────────────────

async function waitForReady(maxMs = 300_000): Promise<void> {
  const deadline = Date.now() + maxMs;
  let lastStatus = 0;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${BASE}/api/config`, { signal: AbortSignal.timeout(5000) });
      lastStatus = r.status;
      if (r.status === 200) return;
    } catch {}
    await sleep(3000);
    process.stderr.write('.');
  }
  throw new Error(
    `YouTrack did not become ready within ${maxMs / 1000}s. Last HTTP status: ${lastStatus}`
  );
}

// ── Hub API (admin Basic auth) ─────────────────────────────────────────────────

async function hubRequest<T = any>(
  path: string,
  options: { method?: string; body?: object } = {}
): Promise<T> {
  const res = await fetch(`${BASE}/hub/api/rest${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: basicAuthHeader(),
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

async function getAdminUserId(): Promise<string> {
  const me = await hubRequest<{ id: string; login: string }>('/users/me?fields=id,login');
  process.stderr.write(`Authenticated as Hub user "${me.login}" (id=${me.id}).\n`);
  return me.id;
}

async function findYouTrackServiceId(): Promise<string> {
  type ServicesResp = { services: Array<{ id: string; name: string; applicationName?: string }> };
  const resp = await hubRequest<ServicesResp>('/services?fields=id,name,applicationName');
  const yt = resp.services?.find(
    (s: any) => s.applicationName === 'YouTrack' || s.name === 'YouTrack'
  );
  if (!yt)
    throw new Error(
      `Could not find YouTrack service in Hub. Available: ${JSON.stringify(
        resp.services?.map((s: any) => s.name)
      )}`
    );
  return yt.id;
}

async function createPermanentToken(userId: string, ytServiceId: string): Promise<string> {
  process.stderr.write('Creating permanent YouTrack token...\n');
  // Hub uses lowercase "permanenttokens" (not "permanentTokens")
  const resp = await hubRequest<{ token: string }>(
    `/users/${userId}/permanenttokens`,
    {
      method: 'POST',
      body: {
        name: `ci-e2e-${Date.now()}`,
        scope: [{ id: ytServiceId }],
      },
    }
  );
  if (!resp.token) throw new Error(`Hub returned no token. Response: ${JSON.stringify(resp)}`);
  return resp.token;
}

// ── YouTrack project ──────────────────────────────────────────────────────────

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
  if (!res.ok)
    throw new Error(`YouTrack API ${options.method ?? 'GET'} ${path} → ${res.status}: ${text}`);
  return JSON.parse(text) as T;
}

async function ensureTestProject(ytToken: string): Promise<void> {
  try {
    await ytRequest(`/admin/projects/${PROJECT_SHORT}?fields=id,shortName`, ytToken);
    process.stderr.write(`Project "${PROJECT_SHORT}" already exists.\n`);
    return;
  } catch (e: any) {
    if (!e.message.includes('404') && !e.message.includes('Not Found')) throw e;
  }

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

async function isAlreadyInstalled(): Promise<boolean> {
  try {
    const r = await fetch(`${BASE}/api/config`, { signal: AbortSignal.timeout(5000) });
    return r.status === 200;
  } catch {
    return false;
  }
}

async function main() {
  let ytToken = process.env.YT_TOKEN;

  if (!ytToken) {
    const alreadyInstalled = await isAlreadyInstalled();

    if (!alreadyInstalled) {
      // Fresh instance — complete wizard first
      process.stderr.write(`Waiting for YouTrack wizard to start at ${BASE}...\n`);
      const wizardToken = await waitForWizardToken();
      process.stderr.write(`\nWizard token acquired. Completing wizard...\n`);

      await completeWizard(wizardToken);

      process.stderr.write('Waiting for YouTrack to finish installation...\n');
      await waitForReady();
      process.stderr.write('\nYouTrack is ready.\n');
    } else {
      process.stderr.write(`YouTrack already installed at ${BASE}.\n`);
    }

    // Bootstrap via Hub API using admin credentials set during wizard
    const userId = await getAdminUserId();
    const ytServiceId = await findYouTrackServiceId();
    ytToken = await createPermanentToken(userId, ytServiceId);
    process.stderr.write('Permanent token created.\n');
  } else {
    process.stderr.write(`Connecting to YouTrack at ${BASE}...\n`);
    await waitForReady();
    process.stderr.write('\nYouTrack is ready. Using existing YT_TOKEN from environment.\n');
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
