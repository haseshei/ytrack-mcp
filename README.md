# YouTrack MCP Server

A Model Context Protocol (MCP) server that connects AI assistants to YouTrack for issue tracking, project management, and knowledge base operations.

## What is this?

This server lets AI assistants (like Claude) interact with YouTrack through a standardized protocol. It handles issues, projects, time tracking, workflows, and articles with automatic retry logic, structured logging, and multi-transport support (stdio for IDE integrations, HTTP for network clients).

## Quick Start

### Using npm link / npx (Recommended for Claude Code)

After cloning and building:

```bash
npm ci
npm run build -w ytrack-mcp
```

Add to your MCP config (see [Claude Code Setup](#claude-desktop--claude-code-setup) below).

### Running directly

```bash
export YT_BASE=https://your-youtrack-instance.youtrack.cloud
export YT_TOKEN=perm:your-permanent-token

npm run build -w ytrack-mcp
npm run start -w ytrack-mcp
```

The server starts with stdio transport by default. For HTTP (network clients):

```bash
HTTP_ENABLED=true STDIO_ENABLED=false HTTP_PORT=3000 npm run start -w ytrack-mcp
```

## Available Tools

Six tools cover all YouTrack operations. Each accepts an `action` parameter that selects the operation.

### `manageIssues`
Single-issue operations: `create`, `get`, `update`, `search`, `link`, `getAttachments`

### `bulkIssues`
Bulk operations: `create` (flat list), `createWithHierarchy` (parent-child structure), `update` (uniform or per-issue mode)

### `manageProjects`
Project operations: `list`, `get`, `create`, `assessCapabilities`, `getFieldValues`, `currentUser`

> **Tip:** Use `getFieldValues` before bulk-updating issues — it returns the valid values for custom fields like State, Priority, and Type.

### `manageComments`
Issue comment operations: `get`, `add`, `update`, `delete`

### `manageWorkItems`
Time tracking: `add`, `get`, `update`, `delete`, `total`

### `manageArticles`
Knowledge base: `list`, `get`, `create`, `update`, `delete`, `listTags`, `appendContent`, `prependContent`, `replaceInContent`, `getChildren`, `getParent`, `setParent`, `removeParent`

## Configuration

### Required

```bash
YT_BASE=https://your-youtrack-instance.youtrack.cloud
YT_TOKEN=perm:your-permanent-token
```

`YT_BASE` must be the full context root of your YouTrack instance — no trailing slash:

| Deployment | Example `YT_BASE` |
|---|---|
| YouTrack Cloud (youtrack.cloud) | `https://example.youtrack.cloud` |
| YouTrack Cloud (myjetbrains.com) | `https://example.myjetbrains.com/youtrack` |
| YouTrack Server | `https://youtrack.example.com` or `https://example.com/youtrack` |

> **YouTrack 2026.1+**: The Hub REST API (`/hub/api/rest/...`) was deprecated for YouTrack-managed data. This server uses only the YouTrack REST API (`/api/...`) and is unaffected by that change.

### Optional

```bash
# Transport
STDIO_ENABLED=true          # Enable stdio transport (default: true)
HTTP_ENABLED=false          # Enable HTTP transport (default: false)
HTTP_PORT=3000              # HTTP server port (default: 3000)
HTTP_HOST=0.0.0.0           # HTTP server host (default: 0.0.0.0)

# Logging
LOG_LEVEL=INFO              # ERROR, WARN, INFO, or DEBUG (default: INFO)

# Bulk operation performance
BULK_UPDATE_MAX_CONCURRENT=10     # Max simultaneous requests (default: 10)
BULK_UPDATE_BATCH_SIZE=50         # Issues per batch (default: 50)
```

See [Bulk Update Configuration](docs/BULK_UPDATE_CONFIGURATION.md) for the full list.

## Claude Desktop / Claude Code Setup

Add a `mcpServers` entry pointing at the built server entry point.

**`~/Library/Application Support/Claude/claude_desktop_config.json`** (Claude Desktop on macOS):

```json
{
  "mcpServers": {
    "youtrack": {
      "command": "node",
      "args": ["/path/to/youtrackmcp/packages/server/dist/mcp-multi-transport-server.js"],
      "env": {
        "YT_BASE": "https://your-instance.youtrack.cloud",
        "YT_TOKEN": "perm_your_token"
      }
    }
  }
}
```

**`~/.claude/settings.json`** (Claude Code global) or **`.claude/settings.json`** (per-project): add the same `mcpServers` block.

Restart Claude Desktop or reload the window after editing.

## Development

```bash
npm ci                            # install all workspace deps
npm run build -w ytrack-mcp       # build server
npm test -w ytrack-mcp            # unit + integration tests
npm run test:watch -w ytrack-mcp  # watch mode

# Run a specific test file
npx vitest tests/integration/mcp-compliance.test.ts --run

# Debug logging
LOG_LEVEL=DEBUG npm run start -w ytrack-mcp
```

### Project Structure

```
packages/
  server/src/
  ├── ports/           # Outbound port interfaces (repository contracts)
  ├── adapters/
  │   ├── youtrack/    # YouTrack REST implementations
  │   └── cache/       # Cache-aside decorator implementations
  ├── tools/           # MCP tool registrations and action classes
  │   ├── issues/      # manageIssues + bulkIssues
  │   ├── projects/    # manageProjects
  │   ├── articles/    # manageArticles
  │   └── time-tracking/ # manageWorkItems
  ├── youtrack/        # HTTP client, query builder, retry logic
  ├── cache/           # MetadataCache (TTL + LRU eviction)
  ├── bulk/            # Batch orchestrator, concurrency limiter
  ├── transport/       # MCP stdio and HTTP transport layer
  ├── logging/         # Structured JSON logger
  └── config/          # Constants and environment config
  packages/e2e/        # End-to-end test suite (requires live YouTrack)
```

Tools are registered at startup via `registerTool()`. Each tool's handler is a dispatch table of action classes (`src/tools/*/actions/`).

### Architecture

The server uses a hexagonal (ports + adapters) architecture for the outbound YouTrack calls:

```
Tool → IXxxRepository (port) → YouTrackXxxRepository (adapter) → YouTrackClient → API
                             ↗
             CachedXxxRepository (optional cache decorator)
```

Repositories are wired at startup in `mcp-multi-transport-server.ts` and accessed via `getRepositoryContainer()`. See [ADR-001](docs/adr/001-hexagonal-outbound-ports.md) for the rationale.

## Troubleshooting

### Server won't start

**"YT_BASE is required" / "YT_TOKEN is required"**
```bash
export YT_BASE=https://your-youtrack-instance.youtrack.cloud
export YT_TOKEN=perm:your-token
```

**"Port already in use"**
```bash
lsof -i :3000          # find what's using the port
HTTP_PORT=3333 npm run start -w ytrack-mcp
```

### API calls failing

**401 Unauthorized** — test your token:
```bash
curl -H "Authorization: Bearer $YT_TOKEN" "$YT_BASE/api/admin/projects?top=1"
```
If it fails, regenerate in YouTrack: Profile → Authentication → Tokens → New Token.

**429 Too Many Requests** — reduce concurrency:
```bash
BULK_UPDATE_MAX_CONCURRENT=3 npm run start -w ytrack-mcp
```

**Connection timeout**
```bash
curl -I $YT_BASE    # check YouTrack is reachable
```

### Testing the server manually

```bash
# stdio
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | npm run start:stdio -w ytrack-mcp

# HTTP
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

curl http://localhost:3000/health
```

For bulk operation issues, see the [Bulk Update Troubleshooting Guide](docs/BULK_UPDATE_TROUBLESHOOTING.md).

## Documentation

- [Architecture Decision Records](docs/adr/) — design decisions and rationale
- [Improvement Plan](docs/IMPROVEMENT_PLAN.md) — implemented changes by phase
- [Multi-Transport Setup](docs/MULTI_TRANSPORT_SETUP.md) — configuring stdio and HTTP transports
- [Bulk Update Performance](docs/BULK_UPDATE_PERFORMANCE.md) — tuning large-scale updates
- [Bulk Update Configuration](docs/BULK_UPDATE_CONFIGURATION.md) — all configuration options
- [Bulk Update Troubleshooting](docs/BULK_UPDATE_TROUBLESHOOTING.md) — common issues

## License

MIT
