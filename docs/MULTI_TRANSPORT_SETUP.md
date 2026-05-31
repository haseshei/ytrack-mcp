# Multi-Transport Setup Guide

## Overview

The YouTrack MCP server supports multiple transport protocols simultaneously, allowing different AI clients to connect using their preferred communication method:

- **Stdio Transport**: For Kiro IDE integration via standard input/output
- **HTTP Transport**: For ChatGPT integration with streaming support and CORS

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    MCP Tool Layer                       │
│              (12 Consolidated Tools)                    │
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
MCP_MODE=multi                    # Enable multi-transport mode
HTTP_PORT=3333                   # HTTP transport port
STDIO_ENABLED=true               # Enable stdio transport
HTTP_ENABLED=true                # Enable HTTP transport

# CORS Configuration (for web-based ChatGPT)
CORS_ORIGIN=https://chatgpt.com  # Allow ChatGPT origin
CORS_CREDENTIALS=true            # Enable credentials

# Logging
DEBUG=mcp:*                      # Enable debug logging
LOG_LEVEL=info                   # Set log level
```

### Transport-Specific Configuration

#### Stdio Transport (Kiro)

```typescript
// Configuration for Kiro IDE integration
const stdioConfig = {
  enabled: process.env.STDIO_ENABLED !== 'false',
  timeout: 30000,              // 30 second timeout
  bufferSize: 1024 * 1024,     // 1MB buffer
  encoding: 'utf8'
};
```

#### HTTP Transport (ChatGPT)

```typescript
// Configuration for ChatGPT integration
const httpConfig = {
  enabled: process.env.HTTP_ENABLED !== 'false',
  port: parseInt(process.env.HTTP_PORT || '3333'),
  host: process.env.HTTP_HOST || '0.0.0.0',
  cors: {
    origin: process.env.CORS_ORIGIN || true,
    credentials: process.env.CORS_CREDENTIALS === 'true',
    methods: ['GET', 'POST', 'OPTIONS'],
    headers: ['Content-Type', 'Authorization']
  },
  streaming: {
    enabled: true,
    timeout: 60000,            // 60 second timeout
    keepAlive: true
  }
};
```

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
        "MCP_MODE": "stdio",
        "STDIO_ENABLED": "true",
        "HTTP_ENABLED": "false"
      },
      "disabled": false,
      "autoApprove": ["getCurrentUser", "listProjects", "searchIssues"]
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
npm start

# Development mode with debug logging
DEBUG=mcp:* npm run dev

# Custom port
HTTP_PORT=8080 npm start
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
export MCP_MODE=multi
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
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"test","version":"1.0.0"},"protocolVersion":"2025-06-18"}}' | node dist/mcp-multi-transport-server.js --stdio-only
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

- **Same Tool Set**: Identical 12 consolidated tools across transports
- **MCP Compliance**: Full MCP 2025-06-18 specification compliance
- **Error Handling**: Consistent error format across transports
- **Logging**: Unified logging with transport-specific context

## Monitoring and Debugging

### Health Check Endpoints

```bash
# Overall server health
curl http://localhost:3333/health

# Transport status
curl http://localhost:3333/status

# Tool availability
curl http://localhost:3333/mcp/tools
```

### Logging Configuration

```bash
# Enable all MCP debug logs
DEBUG=mcp:*

# Transport-specific logs
DEBUG=mcp:transport:*

# Protocol-specific logs  
DEBUG=mcp:protocol:*

# Tool execution logs
DEBUG=mcp:tools:*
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

### Stdio Transport Optimization

```typescript
// Optimized for IDE responsiveness
const stdioOptimizations = {
  responseTimeout: 2000,        // 2 second max response time
  bufferOptimization: true,     // Optimize JSON parsing
  connectionPooling: false,     // Single connection per session
  caching: {
    projectList: 300000,        // Cache projects for 5 minutes
    userInfo: 600000           // Cache user info for 10 minutes
  }
};
```

### HTTP Transport Optimization

```typescript
// Optimized for web integration
const httpOptimizations = {
  responseTimeout: 30000,       // 30 second max for complex operations
  streaming: true,              // Enable response streaming
  compression: true,            // Enable gzip compression
  connectionPooling: true,      // Reuse HTTP connections
  caching: {
    toolList: 3600000,         // Cache tool list for 1 hour
    schemas: 3600000           // Cache schemas for 1 hour
  }
};
```

### Concurrent Operation Limits

```typescript
const concurrencyLimits = {
  maxConcurrentStdio: 10,       // Max stdio sessions
  maxConcurrentHttp: 50,        // Max HTTP connections
  maxToolsPerSecond: 100,       // Rate limiting
  maxResponseSize: 10485760     // 10MB max response
};
```

## Security Considerations

### Authentication

```bash
# YouTrack token security
YT_TOKEN=perm:your-secure-token  # Use permanent tokens
# Store in secure environment variables, not in code
```

### CORS Security

```typescript
// Restrict CORS origins in production
const corsConfig = {
  origin: [
    'https://chatgpt.com',
    'https://chat.openai.com'
  ],
  credentials: true,
  optionsSuccessStatus: 200
};
```

### Transport Security

```typescript
// Stdio transport security
const stdioSecurity = {
  validateInput: true,          // Validate all JSON-RPC input
  sanitizeOutput: true,         // Sanitize sensitive data
  sessionTimeout: 3600000       // 1 hour session timeout
};

// HTTP transport security
const httpSecurity = {
  rateLimiting: true,           // Enable rate limiting
  requestSizeLimit: 1048576,    // 1MB request limit
  headerValidation: true,       // Validate HTTP headers
  ipWhitelist: []              // Optional IP whitelist
};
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

# Increase tool timeout
export TOOL_TIMEOUT=60000

# Check network connectivity
ping your-youtrack-instance.com
```

### Debug Commands

```bash
# Test individual transports
npm run test:stdio
npm run test:http

# Test tool execution
npm run test:tools

# Test MCP compliance
npm run test:mcp

# Full integration test
npm run test:integration
```

### Log Analysis

```bash
# Filter transport logs
grep "Transport" logs/mcp-server.log

# Filter tool execution logs
grep "Tool.*completed" logs/mcp-server.log

# Filter error logs
grep "ERROR" logs/mcp-server.log | tail -20

# Monitor real-time logs
tail -f logs/mcp-server.log | grep -E "(ERROR|WARN|Transport|Tool)"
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
ENV MCP_MODE=multi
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
      - MCP_MODE=multi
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