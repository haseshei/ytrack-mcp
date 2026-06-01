# Multi-Transport Setup Guide

## Overview

The YouTrack MCP server supports multiple transport protocols simultaneously, allowing different AI clients to connect using their preferred communication method:

- **Stdio Transport**: For Kiro IDE integration via standard input/output
- **HTTP Transport**: For ChatGPT integration with streaming support and CORS

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    MCP Tool Layer                       │
│              (16 Consolidated Tools)                    │
├─────────────────────────────────────────────────────────┤
│                 MCP Protocol Layer                      │
│            (JSON-RPC 2.0 Message Handling)             │
├─────────────────────────────────────────────────────────┤
│                 Transport Layer                         │
│  ┌─────────────────┐    ┌─────────────────────────────┐ │
│  │  Stdio Transport│    │    HTTP Transport           │ │
│  │   (for Kiro)    │    │  (for ChatGPT + Streaming)  │ │
│  └─────────────────┘    └─────────────────────────────┘ │
├─────────────────────────────────────────────────────────┤
│                YouTrack API Layer                       │
└─────────────────────────────────────────────────────────┘
```

## Configuration

### Environment Variables

```bash
# YouTrack Configuration (Required)
YT_BASE=https://your-youtrack-instance.com
YT_TOKEN=your-youtrack-token

# Transport Configuration
STDIO_ENABLED=true               # Enable stdio transport (default: true)
HTTP_ENABLED=true                # Enable HTTP transport (default: false)
HTTP_PORT=3333                   # HTTP transport port

# CORS Configuration (for web-based ChatGPT)
CORS_ORIGIN=https://chatgpt.com  # Allow ChatGPT origin

# Logging
LOG_LEVEL=DEBUG                  # Set log level (ERROR, WARN, INFO, DEBUG)
```

### Transport-Specific Configuration

Transport behaviour is controlled entirely via environment variables. Set `STDIO_ENABLED=true` to enable the stdio transport and `HTTP_ENABLED=true` to enable the HTTP transport. Both can be enabled simultaneously for multi-transport operation.

## Setup Instructions

### 1. Kiro IDE Setup (Stdio Transport)

#### Step 1: Configure MCP in Kiro

Create or update `.kiro/settings/mcp.json`:

```json
{
  "mcpServers": {
    "youtrack": {
      "command": "node",
      "args": ["dist/mcp-multi-transport-server.js"],
      "env": {
        "YT_BASE": "https://your-youtrack-instance.com",
        "YT_TOKEN": "your-youtrack-token",
        "STDIO_ENABLED": "true",
        "HTTP_ENABLED": "false"
      },
      "disabled": false,
      "autoApprove": ["getCurrentUser", "manageProjects", "searchIssues"]
    }
  }
}
```

#### Step 2: Test Kiro Connection

1. Open Kiro IDE
2. Check MCP Server view in the feature panel
3. Verify "youtrack" server shows as connected
4. Test with a simple command: "List my YouTrack projects"

#### Step 3: Troubleshooting Kiro

```bash
# Check server logs
tail -f ~/.kiro/logs/mcp-youtrack.log

# Test stdio manually
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"test","version":"1.0.0"},"protocolVersion":"2025-06-18"}}' | node dist/mcp-multi-transport-server.js
```

### 2. ChatGPT Setup (HTTP Transport)

#### Step 1: Start HTTP Server

```bash
# Production mode
HTTP_ENABLED=true STDIO_ENABLED=false npm start

# Development mode with debug logging
LOG_LEVEL=DEBUG HTTP_ENABLED=true STDIO_ENABLED=false npm run dev

# Custom port
HTTP_ENABLED=true STDIO_ENABLED=false HTTP_PORT=8080 npm start
```

#### Step 2: Configure ChatGPT Integration

Add to ChatGPT MCP configuration:

```json
{
  "mcpServers": {
    "youtrack-http": {
      "transport": "http",
      "baseUrl": "http://localhost:3333/mcp",
      "headers": {
        "Content-Type": "application/json"
      },
      "timeout": 30000
    }
  }
}
```

#### Step 3: Test ChatGPT Connection

1. Send HTTP request to test endpoint:

```bash
curl -X POST http://localhost:3333/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

2. Expected response:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "tools": [
      {
        "name": "searchIssues",
        "description": "Search YouTrack issues...",
        ...
      }
    ]
  }
}
```

### 3. Concurrent Multi-Transport Setup

#### Step 1: Enable Both Transports

```bash
# Environment configuration
export YT_BASE=https://your-youtrack-instance.com
export YT_TOKEN=your-youtrack-token
export STDIO_ENABLED=true
export HTTP_ENABLED=true
export HTTP_PORT=3333
export CORS_ORIGIN=https://chatgpt.com
```

#### Step 2: Start Multi-Transport Server

```bash
npm run start:multi
```

#### Step 3: Verify Both Transports

```bash
# Test HTTP transport
curl -X GET http://localhost:3333/health

# Test stdio transport (in separate terminal)
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"test","version":"1.0.0"},"protocolVersion":"2025-06-18"}}' | STDIO_ENABLED=true HTTP_ENABLED=false node dist/mcp-multi-transport-server.js
```

## Transport-Specific Features

### Stdio Transport Features

- **Fast Response Times**: Optimized for IDE performance (< 2 seconds)
- **Session Isolation**: Each Kiro instance gets isolated session
- **Lifecycle Management**: Proper initialization and shutdown handling
- **Error Handling**: Structured error responses for IDE display

### HTTP Transport Features

- **Streaming Support**: Real-time response streaming for long operations
- **CORS Compatibility**: Web-based ChatGPT integration
- **REST API**: Additional REST endpoints for debugging
- **Health Checks**: Monitoring endpoints for service health

### Shared Features

- **Same Tool Set**: Identical 16 consolidated tools across transports
- **MCP Compliance**: Full MCP 2025-06-18 specification compliance
- **Error Handling**: Consistent error format across transports
- **Logging**: Unified logging with transport-specific context

## Monitoring and Debugging

### Health Check Endpoints

```bash
# Overall server health
curl http://localhost:3333/health
```

### Logging Configuration

```bash
# Enable debug logs
LOG_LEVEL=DEBUG npm start
```

### Log Output Examples

```
[2025-01-01T12:00:00.000Z] [INFO] [TransportManager] Transport Manager initialized
[2025-01-01T12:00:00.001Z] [INFO] [TransportManager] Registered transport: stdio (stdio)
[2025-01-01T12:00:00.002Z] [INFO] [TransportManager] Registered transport: http (http)
[2025-01-01T12:00:00.003Z] [INFO] [TransportManager] Starting all transports in order: stdio, http
[2025-01-01T12:00:00.010Z] [INFO] [TransportManager] Started transport: stdio
[2025-01-01T12:00:00.050Z] [INFO] [TransportManager] Started transport: http on port 3333
[2025-01-01T12:00:00.051Z] [INFO] [TransportManager] Transport startup complete: 2 successful, 0 failed
```

## Performance Optimization

Performance tuning is done via environment variables. Key variables:

```bash
BULK_UPDATE_MAX_CONCURRENT=10   # Max simultaneous YouTrack API requests for bulk ops (default: 10)
BULK_UPDATE_BATCH_SIZE=50       # Issues per batch in bulk operations (default: 50)
```

See [Configuration Guide](BULK_UPDATE_CONFIGURATION.md) for details.

## Security Considerations

### Authentication

```bash
# YouTrack token security
YT_TOKEN=perm:your-secure-token  # Use permanent tokens
# Store in secure environment variables, not in code
```

### CORS Security

Restrict allowed origins via the `CORS_ORIGIN` environment variable:

```bash
CORS_ORIGIN=https://chatgpt.com npm start
```

## Troubleshooting

### Common Issues

#### 1. "Transport startup failed"

**Symptoms**: Server fails to start, transport errors in logs

**Solutions**:
```bash
# Check port availability
netstat -an | grep 3333

# Check environment variables
env | grep YT_

# Check YouTrack connectivity
curl -H "Authorization: Bearer $YT_TOKEN" "$YT_BASE/api/admin/projects"
```

#### 2. "Stdio connection timeout"

**Symptoms**: Kiro shows connection timeout, no response from server

**Solutions**:
```bash
# Test stdio manually
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"test","version":"1.0.0"},"protocolVersion":"2025-06-18"}}' | timeout 10 node dist/mcp-multi-transport-server.js

# Check for hanging processes
ps aux | grep mcp-multi-transport-server

# Increase timeout in Kiro config
```

#### 3. "HTTP CORS errors"

**Symptoms**: Browser console shows CORS errors, ChatGPT can't connect

**Solutions**:
```bash
# Check CORS configuration
curl -X OPTIONS http://localhost:3333/mcp \
  -H "Origin: https://chatgpt.com" \
  -H "Access-Control-Request-Method: POST"

# Update CORS_ORIGIN environment variable
export CORS_ORIGIN=https://chatgpt.com
```

#### 4. "Tool execution timeout"

**Symptoms**: Tools hang, no response after long wait

**Solutions**:
```bash
# Check YouTrack API response times
time curl -H "Authorization: Bearer $YT_TOKEN" "$YT_BASE/api/issues?top=1"

# Check network connectivity
ping your-youtrack-instance.com
```

### Debug Commands

```bash
# Run unit and integration tests
npm test

# Run e2e tests (requires live YouTrack instance with YT_BASE and YT_TOKEN set)
npm run test:e2e
```

### Log Analysis

Server logs are written to stderr. Pipe or redirect stderr to analyse them:

```bash
# Filter transport logs
node dist/mcp-multi-transport-server.js 2>&1 | grep "Transport"

# Filter tool execution logs
node dist/mcp-multi-transport-server.js 2>&1 | grep "Tool.*completed"

# Filter error logs
node dist/mcp-multi-transport-server.js 2>&1 | grep "ERROR" | tail -20

# Monitor real-time logs (with PM2)
pm2 logs youtrack-mcp
```

## Production Deployment

### Docker Configuration

```dockerfile
FROM node:20-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

COPY dist/ ./dist/
COPY docs/ ./docs/

EXPOSE 3333

ENV NODE_ENV=production
ENV STDIO_ENABLED=true
ENV HTTP_ENABLED=true
ENV HTTP_PORT=3333

CMD ["node", "dist/mcp-multi-transport-server.js"]
```

### Docker Compose

```yaml
version: '3.8'
services:
  youtrack-mcp:
    build: .
    ports:
      - "3333:3333"
    environment:
      - YT_BASE=${YT_BASE}
      - YT_TOKEN=${YT_TOKEN}
      - STDIO_ENABLED=true
      - HTTP_ENABLED=true
      - HTTP_PORT=3333
      - CORS_ORIGIN=https://chatgpt.com
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3333/health"]
      interval: 30s
      timeout: 10s
      retries: 3
```

### Process Management

```bash
# Using PM2 for production
npm install -g pm2

# Start with PM2
pm2 start dist/mcp-multi-transport-server.js --name youtrack-mcp

# Monitor
pm2 status
pm2 logs youtrack-mcp

# Auto-restart on file changes
pm2 start dist/mcp-multi-transport-server.js --name youtrack-mcp --watch
```

## Known Limitations

### HTTP Transport: No Server-Initiated Notifications

The HTTP transport does not support server-push notifications (`tools/list_changed`, etc.).

When a tool causes the server to emit a notification (e.g., the tool registry refreshes), the notification is sent via stdio to Claude Code clients but is silently dropped for HTTP clients. HTTP is a stateless request/response protocol — there is no persistent connection for the server to push on.

**Impact:** HTTP clients (e.g., ChatGPT) will not receive real-time tool list updates. They can still call all tools normally; they just won't be notified automatically when the tool list changes.

**Workaround:** HTTP clients should re-fetch `tools/list` periodically if they need to stay current with server-side changes.

**Future:** SSE (Server-Sent Events) or WebSocket support would allow server-push to HTTP clients. This is tracked as future work.

---

## Conclusion

The multi-transport architecture provides flexible integration options while maintaining consistent functionality across all transport protocols. Proper configuration and monitoring ensure reliable operation for both Kiro IDE and ChatGPT integrations.

For additional support, refer to the integration tests and example configurations in the repository.