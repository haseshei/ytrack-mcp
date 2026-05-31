/**
 * E2E test helpers — server connectivity and client factory.
 *
 * All e2e tests should import `skipWithoutServer` and `ytClient` from here.
 */

import { YouTrackClient } from '../../../src/youtrack/client.js';
import { createLogger, LogLevel } from '../../../src/logging/logger.js';

/** True when the required env vars are present. */
export const hasServer =
  Boolean(process.env.YT_BASE) && Boolean(process.env.YT_TOKEN);

/**
 * Use this as `skipIf` in `describe.skipIf(skipWithoutServer)(...)` blocks.
 * Tests are reported as skipped (not failed) when no real server is configured.
 */
export const skipWithoutServer = !hasServer;

const logger = createLogger('E2ETest', LogLevel.ERROR);

/**
 * Returns a YouTrackClient configured from the environment.
 * Throws if env vars are missing (should only be called inside non-skipped tests).
 */
export function ytClient(): YouTrackClient {
  const base = process.env.YT_BASE;
  const token = process.env.YT_TOKEN;
  if (!base || !token) {
    throw new Error('YT_BASE and YT_TOKEN must be set to run e2e tests');
  }
  return new YouTrackClient(base, token, logger);
}
