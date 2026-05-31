/**
 * Vitest configuration for end-to-end tests.
 *
 * Requires a real YouTrack instance:
 *   YT_BASE=https://your-instance.youtrack.cloud
 *   YT_TOKEN=perm_your_token
 *
 * Run with:
 *   npm run test:e2e
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/e2e/**/*.test.ts'],
    exclude: ['node_modules/**', 'dist/**'],
    // E2E tests may be slow due to real network calls and retries
    testTimeout: 60000,
    hookTimeout: 30000,
    teardownTimeout: 15000,
    // Run e2e tests sequentially to avoid race conditions on shared YouTrack data
    pool: 'threads',
    poolOptions: {
      threads: {
        singleThread: true
      }
    }
  },
  esbuild: {
    target: 'es2022'
  }
});
