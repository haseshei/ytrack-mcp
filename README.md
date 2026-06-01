# YouTrack MCP Server

A Model Context Protocol (MCP) server that connects AI assistants to YouTrack for issue tracking, project management, and knowledge base operations.

## What is this?

This server lets AI assistants (like Claude in Kiro IDE or ChatGPT) interact with YouTrack through a standardized protocol. It handles issues, projects, time tracking, workflows, and articles with automatic retry logic, structured logging, and multi-transport support.

## Quick Start

### Using Docker (Recommended)

```bash
# Create .env file
cat > .env << EOF
YT_BASE=https://your-youtrack-instance.com
YT_TOKEN=perm:your-permanent-token
HTTP_ENABLED=true
STDIO_ENABLED=false
HTTP_PORT=3333
EOF

# Start the server
docker-compose up -d

# Check logs
docker-compose logs -f
```

The server will be available at `http://localhost:3333`

### Using Node.js

```bash
# Install dependencies
npm install

# Configure
export YT_BASE=https://your-youtrack-instance.com
export YT_TOKEN=your-youtrack-permanent-token

# Build and run
npm run build
npm start
```

The server starts with stdio transport by default (for Kiro IDE). For ChatGPT or other HTTP clients, use:

```bash
HTTP_ENABLED=true STDIO_ENABLED=false HTTP_PORT=3333 npm start
```

## Features

- **16 Consolidated Tools**: Issue creation/management, project operations, time tracking, workflow state changes, and article management
- **Multi-Transport**: Concurrent stdio (Kiro) and HTTP (ChatGPT) support
- **Automatic Retries**: Exponential backoff with jitter for transient failures
- **Structured Logging**: JSON-formatted logs with configurable levels
- **Performance Optimized**: Bulk operations with controlled concurrency, connection pooling, and metadata caching

## Available Tools

### Issue Management
- `createIssue` - Create a single issue
- `bulkCreateIssues` - Create multiple unrelated issues
- `createIssuesWithHierarchy` - Create issues with parent-child relationships
- `linkIssues` - Link existing issues together
- `searchIssues` - Find issues with flexible filtering
- `getIssue` - Get complete issue details
- `updateIssue` - Update issue fields
- `bulkUpdateIssues` - Update multiple issues at once
- `changeIssueState` - Change workflow state and assignee
- `manageComments` - Add, update, and delete issue comments
- `getAttachments` - List and download issue attachments

### Project & Time Tracking
- `manageProjects` - List, get, create, and assess projects
- `manageWorkItems` - Add, get, update, delete, and total time entries

### User
- `getCurrentUser` - Get the currently authenticated user's profile

### Knowledge Base
- `manageArticles` - Create, read, update, delete articles with hierarchy support
- `linkArticles` - Manage article parent-child relationships

## Configuration

### Required Environment Variables

```bash
YT_BASE=https://your-youtrack-instance.com
YT_TOKEN=perm:your-permanent-token
```

### Optional Configuration

```bash
# Transport
STDIO_ENABLED=true          # Enable stdio transport (default: true)
HTTP_ENABLED=false          # Enable HTTP transport (default: false)
HTTP_PORT=3000              # HTTP server port (default: 3000)
HTTP_HOST=0.0.0.0           # HTTP server host (default: 0.0.0.0)

# Logging
LOG_LEVEL=INFO              # ERROR, WARN, INFO, or DEBUG (default: INFO)

# Performance (Bulk Operations)
BULK_UPDATE_MAX_CONCURRENT=10     # Max simultaneous requests (default: 10)
BULK_UPDATE_BATCH_SIZE=50         # Issues per batch (default: 50)
```

See [Configuration Guide](docs/BULK_UPDATE_CONFIGURATION.md) for advanced options.

## Documentation

- [Multi-Transport Setup Guide](docs/MULTI_TRANSPORT_SETUP.md) - Configuring stdio and HTTP transports
- [Architecture Decision Records](docs/adr/) - Design decisions and rationale
- [Bulk Update Performance Guide](docs/BULK_UPDATE_PERFORMANCE.md) - Optimization strategies for large-scale updates
- [Configuration Guide](docs/BULK_UPDATE_CONFIGURATION.md) - Detailed configuration options
- [Troubleshooting Guide](docs/BULK_UPDATE_TROUBLESHOOTING.md) - Common issues and solutions

## Claude Desktop / Claude Code Setup

To use this server with Claude Desktop or Claude Code, add it to your MCP config.

**Claude Desktop** (`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS):

```json
{
  "mcpServers": {
    "youtrack": {
      "command": "node",
      "args": ["/path/to/dist/mcp-multi-transport-server.js"],
      "env": {
        "YT_BASE": "https://your-instance.youtrack.cloud",
        "YT_TOKEN": "perm_your_token"
      }
    }
  }
}
```

**Claude Code** (`.claude/settings.json` in your project, or `~/.claude/settings.json` globally): add the same `mcpServers` block under the `"mcpServers"` key.

After editing, restart Claude Desktop (or reload the window in Claude Code) to pick up the new server.

## Development

```bash
# Run tests
npm test

# Run specific test suite
npx vitest tests/integration/mcp-compliance.test.ts --run

# Enable debug logging
LOG_LEVEL=DEBUG npm start
```

### Project Structure

```
src/
├── config/              # Configuration and constants
├── logging/             # Structured logging
├── transport/           # MCP transport layer (stdio/HTTP)
├── tools/               # MCP tool implementations
├── ports/               # Outbound port interfaces (repository contracts)
├── adapters/            # YouTrack and cache adapter implementations
├── performance/         # Connection pooling and metadata cache
├── youtrack/            # YouTrack API client with retry logic
└── mcp-multi-transport-server.ts
```

## Troubleshooting

### Server won't start

**"YouTrack base URL is required"**
```bash
export YT_BASE=https://your-youtrack-instance.com
export YT_TOKEN=perm:your-token
```

**"Port already in use"**
```bash
# Find what's using the port
lsof -i :3000

# Use a different port
HTTP_PORT=3333 npm start

# Or kill the process
kill $(lsof -t -i:3000)
```

### API calls failing

**401 Unauthorized**
```bash
# Test your token
curl -H "Authorization: Bearer $YT_TOKEN" "$YT_BASE/api/admin/projects?top=1"

# If it fails, regenerate your token in YouTrack:
# Profile → Authentication → Tokens → New Token
```

**Connection timeout / ETIMEDOUT**
```bash
# Check YouTrack is accessible
curl -I $YT_BASE

# If slow, increase timeout
STDIO_TIMEOUT=60000 npm start
```

**429 Too Many Requests**
```bash
# Reduce concurrent requests
BULK_UPDATE_MAX_CONCURRENT=5 npm start
```

### Testing transports

```bash
# Test stdio
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | npm run start:stdio

# Test HTTP
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

# Check server health
curl http://localhost:3000/health
```

### Debug logging

```bash
# Enable detailed logs
LOG_LEVEL=DEBUG npm start

# Filter for errors only
npm start 2>&1 | grep '"level":"ERROR"'

# Monitor retries
npm start 2>&1 | grep "retrying"
```

For bulk operation issues, see [Troubleshooting Guide](docs/BULK_UPDATE_TROUBLESHOOTING.md).

## License

MIT
