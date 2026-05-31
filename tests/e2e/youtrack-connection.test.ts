/**
 * E2E: Basic YouTrack connectivity
 *
 * Verifies that the client can reach the YouTrack instance and authenticate.
 * These are the first tests that should pass in a new environment.
 */

import { describe, it, expect } from 'vitest';
import { skipWithoutServer, ytClient } from './helpers/server.js';

describe.skipIf(skipWithoutServer)('YouTrack connectivity', () => {
  it('should authenticate and return current user', async () => {
    const client = ytClient();
    const user = await client.request<any>('/api/admin/users/me?fields=id,login,fullName,email');

    expect(user).toBeDefined();
    expect(user.login).toBeTruthy();
    expect(user.id).toBeTruthy();
  });

  it('should list at least one project', async () => {
    const client = ytClient();
    const projects = await client.request<any[]>(
      '/api/admin/projects?fields=id,shortName,name&$top=5'
    );

    expect(Array.isArray(projects)).toBe(true);
    expect(projects.length).toBeGreaterThan(0);
    expect(projects[0].shortName).toBeTruthy();
  });

  it('should handle an invalid token gracefully', async () => {
    const base = process.env.YT_BASE!;
    // Use the real YouTrackClient constructor directly so we can pass a bad token
    const { YouTrackClient } = await import('../../src/youtrack/client.js');
    const { createLogger, LogLevel } = await import('../../src/logging/logger.js');
    const badClient = new YouTrackClient(base, 'invalid-token-xyz', createLogger('E2EBad', LogLevel.ERROR));

    await expect(
      badClient.request('/api/admin/users/me?fields=id')
    ).rejects.toThrow();
  });
});
