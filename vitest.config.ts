import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/integration/*-simple.test.ts', 'tests/integration/mcp-compliance.test.ts', 'tests/integration/http-basic.test.ts', 'tests/integration/consolidated-tools.test.ts', 'tests/integration/refactored-tools*.test.ts'],
    exclude: ['node_modules/**', 'dist/**'],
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