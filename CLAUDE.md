# YouTrack MCP — Project Rules for Claude Code

## Commit Message Format (REQUIRED)

All commits must follow **Conventional Commits**. A pre-commit hook (commitlint) will reject any commit that doesn't conform.

```
<type>(<optional scope>): <subject>

[optional body]

[optional footer(s)]
```

### Types

| Type | Semantic Version Impact | Use for |
|------|------------------------|---------|
| `feat` | **minor bump** | New user-visible capability |
| `fix` | **patch bump** | Bug fix |
| `feat!` | **major bump** | Breaking change (also use `BREAKING CHANGE:` in footer) |
| `refactor` | no bump | Internal restructure, no behavior change |
| `chore` | no bump | Tooling, deps, config |
| `ci` | no bump | CI/CD pipeline changes |
| `docs` | no bump | Documentation only |
| `test` | no bump | Adding or fixing tests |
| `perf` | no bump | Performance improvement without API change |

### Examples

```
feat(issues): add bulk state transition tool
fix(cache): prevent eviction race condition on concurrent writes
chore(deps): remove unused node-fetch
refactor(transport): dissolve performance/ into honest module locations
```

### Rules
- Subject line: lowercase, imperative mood, no trailing period, ≤ 72 chars
- Body lines: ≤ 100 chars
- Never use `WIP`, `fix stuff`, `update`, or other vague messages

## Triggering a Release

Releases are NOT triggered by pushing to a branch. Use the GitHub Actions **workflow_dispatch**:

1. Go to **Actions → Release** in the private repo
2. Click **Run workflow**
3. Select bump type: `patch`, `minor`, or `major`
4. The workflow will: run e2e tests → bump the version in `packages/server/package.json` → commit + tag → push to public repo + create GitHub Release

**Do not manually edit `packages/server/package.json` version.** The release workflow owns that.

## Project Structure

```
packages/
  server/    — ytrack-mcp (MCP server, published as a release artifact)
  e2e/       — @youtrack-mcp/e2e (end-to-end test suite, not published)
```

Architecture follows hexagonal (ports + adapters):
- `src/ports/` — pure TypeScript interfaces (no dependencies)
- `src/adapters/youtrack/` — YouTrack REST implementations
- `src/adapters/cache/` — cached decorator implementations
- `src/cache/` — MetadataCache (TTL, LRU eviction, stats)
- `src/bulk/` — batching, concurrency limiter, orchestrator
- `src/youtrack/` — connection pool, query builder, domain operations
- `src/transport/` — STDIO and HTTP MCP transports

## Security Constraints

- **Never commit `.env` files.** Both `.env` and `.env.backup` are gitignored and contain real credentials.
- **Never display, log, or read `.env.backup`.** It contains a live YouTrack token.
- The `PUBLIC_REPO_TOKEN` GitHub secret is a classic PAT — do not expose it in logs.

## Transport Defaults

- `STDIO_ENABLED` defaults to `true` (required for Claude Code integration)
- `HTTP_ENABLED` defaults to `false` (must be explicitly set to `"true"`)

This is intentional. Claude Code spawns the server over STDIO; HTTP is opt-in for network clients.

## Development

```bash
npm ci                          # install deps (all workspaces)
npm run build -w ytrack-mcp     # build server
npm test -w ytrack-mcp          # unit + integration tests
npm test -w @youtrack-mcp/e2e   # e2e tests (requires live YouTrack)
```
