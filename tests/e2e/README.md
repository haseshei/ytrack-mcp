# E2E Tests

These tests run against a **real YouTrack server**. They are excluded from the default
`npm test` run and are intended for use in a staging/release workflow.

## Running

```bash
# Required environment variables
export YT_BASE=https://your-youtrack-instance.cloud
export YT_TOKEN=perm_your_permanent_token

npm run test:e2e
```

## Requirements

| Variable | Description |
|----------|-------------|
| `YT_BASE` | Base URL of your YouTrack instance, e.g. `https://company.youtrack.cloud` |
| `YT_TOKEN` | Permanent API token with read/write access to at least one project |

If either variable is missing, all tests in this suite are **skipped automatically** — they
will not fail, just be reported as skipped.

## Design

- Each test file is self-contained and cleans up any data it creates.
- Tests are safe to run multiple times (idempotent where possible).
- Failures here indicate a real regression in live-server behaviour, not a unit bug.

## Adding new e2e tests

1. Create `tests/e2e/<feature>.test.ts`
2. Import helpers from `./helpers/server.js`:
   ```ts
   import { skipWithoutServer, ytClient } from './helpers/server.js'
   ```
3. Gate every `describe` with `skipIf: skipWithoutServer` (see existing tests for the pattern)
4. Use the `ytClient()` helper to get a pre-configured `YouTrackClient`
