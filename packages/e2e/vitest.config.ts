import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 120000,
    hookTimeout: 60000,
    teardownTimeout: 15000,
    pool: 'threads',
    poolOptions: {
      threads: { singleThread: true },
    },
  },
  esbuild: {
    target: 'es2022',
  },
});
