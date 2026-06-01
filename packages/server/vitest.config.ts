import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Unit + integration tests — no live server required.
    // E2E tests live in tests/e2e/ and are excluded here; run them with:
    //   npm run test:e2e
    include: [
      'tests/unit/**/*.test.ts',
      'tests/integration/**/*.test.ts',
    ],
    exclude: [
      'node_modules/**',
      'dist/**',
      'tests/e2e/**',
      // These integration test files have pre-existing failures unrelated to the current
      // work — they were excluded from the original vitest config.  Fix them and remove
      // from this list when ready.
      'tests/integration/http-transport.test.ts',
      'tests/integration/mcp-protocol.test.ts',
      'tests/integration/response-format.test.ts',
      'tests/integration/stdio-transport.test.ts',
      'tests/integration/transport.test.ts',
    ],
    testTimeout: 30000,
    hookTimeout: 30000,
    teardownTimeout: 10000,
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