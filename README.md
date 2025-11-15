# YouTrack MCP Server

A Model Context Protocol (MCP) server providing YouTrack integration with strict type enforcement, multi-transport support, and production-ready features including structured logging, automatic retry logic, and comprehensive error handling.

## Features

- **Multi-Transport Support**: Concurrent stdio (Kiro IDE) and HTTP (ChatGPT) integration
- **12 Consolidated Tools**: Streamlined YouTrack operations for issues, projects, time tracking, and workflows
- **Structured Logging**: JSON-formatted logs with configurable levels and context
- **Automatic Retry Logic**: Exponential backoff with jitter for transient failures
- **Centralized Configuration**: Named constants and environment-based configuration
- **MCP 2025-06-18 Compliance**: Full specification compliance with strict type enforcement
- **Production Ready**: Comprehensive error handling, validation, and monitoring

## Quick Start

### Installation

```bash
npm install
npm run build
```

### Configuration

Set required environment variables:

```bash
export YT_BASE=https://your-youtrack-instance.com
export YT_TOKEN=your-youtrack-permanent-token
```

### Running the Server

```bash
# Start with both transports (default)
npm start

# Start with stdio only (for Kiro)
MCP_MODE=stdio npm start

# Start with HTTP only (for ChatGPT)
MCP_MODE=http HTTP_PORT=3333 npm start
```

## Configuration

### Environment Variables

#### Required Configuration

| Variable | Description | Example |
|----------|-------------|---------|
| `YT_BASE` | YouTrack instance URL | `https://youtrack.example.com` |
| `YT_TOKEN` | YouTrack permanent token | `perm:your-token-here` |

#### Transport Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `MCP_MODE` | `stdio` | Transport mode: `stdio`, `http`, or `both` |
| `HTTP_PORT` | `3000` | HTTP server port |
| `HTTP_HOST` | `0.0.0.0` | HTTP server host |
| `CORS_ORIGIN` | `*` | CORS allowed origins (comma-separated or `*`) |

#### Logging Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `LOG_LEVEL` | `INFO` | Log level: `ERROR`, `WARN`, `INFO`, or `DEBUG` |

#### Advanced Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `STDIO_TIMEOUT` | `30000` | Stdio operation timeout (ms) |
| `STDIO_BUFFER_SIZE` | `1048576` | Stdio buffer size (bytes) |
| `HTTP_TIMEOUT` | `30000` | HTTP operation timeout (ms) |
| `RETRY_ALL_OPERATIONS` | `false` | Enable retries for mutations (⚠️ may cause duplicates) |
| `REPO_ROOT` | `process.cwd()` | Repository root path |
| `DOCS_ROOT` | `${REPO_ROOT}/docs` | Documentation root path |

### Configuration Constants

The server uses centralized configuration constants defined in `src/config/constants.ts`:

```typescript
// Timeout constants (milliseconds)
TIMEOUTS.DEFAULT_OPERATION = 30000
TIMEOUTS.SHUTDOWN = 10000
TIMEOUTS.YOUTRACK_API = 30000

// Buffer sizes (bytes)
BUFFER_SIZES.STDIO_DEFAULT = 1048576  // 1MB
BUFFER_SIZES.STDIO_MAX = 10485760     // 10MB

// Pagination limits
LIMITS.DEFAULT_ISSUE_LIMIT = 50
LIMITS.MAX_ISSUE_LIMIT = 200

// Retry configuration
RETRY.MAX_ATTEMPTS = 3
RETRY.INITIAL_DELAY = 1000            // 1 second
RETRY.MAX_DELAY = 10000               // 10 seconds
RETRY.BACKOFF_MULTIPLIER = 2
RETRY.JITTER_FACTOR = 0.1
```

## Structured Logging

The server uses structured JSON logging with configurable log levels. All logs are written to stderr to avoid interfering with stdio transport.

### Log Levels

- **ERROR**: Errors requiring immediate attention
- **WARN**: Potentially problematic situations
- **INFO**: General operational messages (default)
- **DEBUG**: Detailed diagnostic information

### Using the Logger

```typescript
import { createLogger, LogLevel } from './logging/logger.js';

// Create a component-specific logger
const logger = createLogger('MyComponent', LogLevel.INFO);

// Log messages with context
logger.info('Operation started', { operation: 'processData', userId: '123' });
logger.warn('Rate limit approaching', { remaining: 10, limit: 100 });
logger.error('Operation failed', { 
  operation: 'processData', 
  error: 'Connection timeout',
  retryAttempt: 3 
});
logger.debug('Processing item', { itemId: '456', step: 'validation' });
```

### Log Output Format

```json
{
  "timestamp": "2024-01-15T10:30:45.123Z",
  "level": "INFO",
  "message": "Operation started",
  "component": "MyComponent",
  "operation": "processData",
  "userId": "123"
}
```

### Enabling Debug Logging

```bash
# Enable debug logging for all components
LOG_LEVEL=DEBUG npm start

# View logs in real-time
npm start 2>&1 | grep -E "(ERROR|WARN)"
```

## Retry Logic

The server automatically retries transient failures using exponential backoff with jitter.

### Automatic Retry (Safe Operations Only)

**By default**, only safe, idempotent operations (GET, HEAD, OPTIONS) are automatically retried:

```typescript
// GET requests automatically retry on transient failures
const issue = await youtrackClient.getIssue('PROJECT-123');

// POST/PUT/DELETE do NOT retry by default to prevent duplicates
const newIssue = await youtrackClient.createIssue(data); // No retry
```

### Enabling Retries for All Operations

To enable retries for mutations (POST, PUT, DELETE), set the environment variable:

```bash
export RETRY_ALL_OPERATIONS=true
```

⚠️ **WARNING**: Enabling retries for mutations can cause duplicate operations if a request succeeds but returns an error. Use with caution.

### Retryable Errors

The following errors trigger automatic retry (for GET/HEAD/OPTIONS):

- **Network errors**: `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, `ENOTFOUND`
- **Server errors**: HTTP 500-599
- **Rate limits**: HTTP 429
- **Gateway errors**: HTTP 502, 503, 504

### Non-Retryable Errors

- **Client errors**: HTTP 400-499 (except 429) - indicate problems with the request
- **Mutations by default**: POST, PUT, DELETE, PATCH - to prevent duplicate operations

### Custom Retry Configuration

```typescript
import { withRetry } from './youtrack/retry.js';

// Use custom retry options
const result = await withRetry(
  () => riskyOperation(),
  {
    maxAttempts: 5,
    initialDelay: 2000,
    maxDelay: 30000,
    shouldRetry: (error) => error.code === 'TEMPORARY_FAILURE'
  },
  logger
);
```

### Retry Behavior

1. **Initial attempt**: Execute operation immediately
2. **First retry**: Wait 1 second (with jitter)
3. **Second retry**: Wait 2 seconds (with jitter)
4. **Third retry**: Wait 4 seconds (with jitter)
5. **Failure**: Throw last error after all attempts exhausted

Jitter (±10%) prevents thundering herd problems when multiple clients retry simultaneously.

## Troubleshooting

### Common Issues

#### Connection Timeout

**Symptoms**: Operations fail with timeout errors

**Log Example**:
```json
{
  "timestamp": "2024-01-15T10:30:45.123Z",
  "level": "ERROR",
  "message": "All retry attempts exhausted",
  "component": "YouTrackClient",
  "error": "ETIMEDOUT",
  "totalAttempts": 3
}
```

**Solutions**:
- Check network connectivity to YouTrack instance
- Verify YouTrack instance is accessible: `curl -I $YT_BASE`
- Increase timeout: `STDIO_TIMEOUT=60000 npm start`
- Check firewall rules and proxy settings

#### Authentication Failure

**Symptoms**: API calls fail with 401 Unauthorized

**Log Example**:
```json
{
  "timestamp": "2024-01-15T10:30:45.123Z",
  "level": "ERROR",
  "message": "YouTrack API request failed",
  "component": "YouTrackClient",
  "error": "YouTrack API Error 401: Unauthorized",
  "endpoint": "/api/issues"
}
```

**Solutions**:
- Verify token is valid: `curl -H "Authorization: Bearer $YT_TOKEN" "$YT_BASE/api/admin/projects"`
- Check token has required permissions
- Regenerate token if expired
- Ensure token is a permanent token (starts with `perm:`)

#### Rate Limiting

**Symptoms**: Operations fail with 429 Too Many Requests

**Log Example**:
```json
{
  "timestamp": "2024-01-15T10:30:45.123Z",
  "level": "WARN",
  "message": "Operation failed, retrying (attempt 1/3)",
  "component": "YouTrackClient",
  "error": "YouTrack API Error 429: Too Many Requests",
  "nextRetryIn": 1050
}
```

**Solutions**:
- Wait for automatic retry (happens automatically)
- Reduce request frequency
- Check YouTrack instance rate limits
- Contact YouTrack administrator to increase limits

#### Transport Startup Failed

**Symptoms**: Server fails to start

**Log Example**:
```json
{
  "timestamp": "2024-01-15T10:30:45.123Z",
  "level": "ERROR",
  "message": "Transport startup failed",
  "component": "TransportManager",
  "transport": "http",
  "error": "EADDRINUSE: address already in use"
}
```

**Solutions**:
- Check if port is already in use: `lsof -i :3000`
- Use different port: `HTTP_PORT=3333 npm start`
- Kill process using the port: `kill $(lsof -t -i:3000)`

#### Invalid Configuration

**Symptoms**: Server fails to start with configuration error

**Log Example**:
```json
{
  "timestamp": "2024-01-15T10:30:45.123Z",
  "level": "ERROR",
  "message": "Configuration validation failed",
  "component": "ConfigLoader",
  "error": "YouTrack base URL is required. Set YT_BASE or YOUTRACK_BASE_URL environment variable."
}
```

**Solutions**:
- Set required environment variables
- Check environment variable names (case-sensitive)
- Validate URL format: `echo $YT_BASE`
- Review configuration documentation above

### Debug Commands

```bash
# Test YouTrack connectivity
curl -H "Authorization: Bearer $YT_TOKEN" "$YT_BASE/api/admin/projects?top=1"

# Test stdio transport
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | npm run mcp-stdio

# Test HTTP transport
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

# Check server health
curl http://localhost:3000/health

# Run tests
npm test

# Run specific test suite
npx vitest tests/integration/mcp-compliance.test.ts --run
```

### Log Analysis

```bash
# Filter error logs
npm start 2>&1 | grep '"level":"ERROR"'

# Filter by component
npm start 2>&1 | grep '"component":"YouTrackClient"'

# Monitor retry attempts
npm start 2>&1 | grep "retrying"

# Count errors by type
npm start 2>&1 | grep '"level":"ERROR"' | jq -r '.error' | sort | uniq -c

# View last 20 errors
npm start 2>&1 | grep '"level":"ERROR"' | tail -20 | jq .
```

### Performance Monitoring

```bash
# Enable debug logging for performance analysis
LOG_LEVEL=DEBUG npm start 2>&1 | grep -E "(started|completed|duration)"

# Monitor retry frequency
npm start 2>&1 | grep "retry" | wc -l

# Check average response times
npm start 2>&1 | grep "duration" | jq -r '.duration' | awk '{sum+=$1; count++} END {print sum/count}'
```

## Development

### Project Structure

```
src/
├── config/              # Configuration and constants
│   ├── constants.ts     # Centralized constants
│   ├── environment.ts   # Environment variable loading
│   └── index.ts         # Configuration exports
├── logging/             # Structured logging
│   ├── logger.ts        # Logger implementation
│   └── index.ts         # Logging exports
├── transport/           # Transport layer
│   ├── base-transport.ts
│   ├── stdio-transport.ts
│   ├── http-transport.ts
│   └── mcp-protocol.ts  # Protocol handler
├── tools/               # MCP tools
│   ├── issues/          # Issue management tools
│   ├── projects/        # Project management tools
│   ├── time-tracking/   # Time tracking tools
│   └── workflow/        # Workflow tools
├── youtrack/            # YouTrack API client
│   ├── client.ts        # API client with retry logic
│   ├── retry.ts         # Retry logic implementation
│   └── issues.ts        # Issue operations
└── mcp-multi-transport-server.ts  # Main server
```

### Running Tests

```bash
# Run all tests
npm test

# Run specific test suite
npx vitest tests/integration/mcp-compliance.test.ts --run

# Run with coverage
npm run test:coverage

# Run in watch mode (development)
npx vitest
```

### Code Examples

#### Creating a New Tool

```typescript
import { registerTool } from './tools/registry.js';
import { createLogger } from './logging/logger.js';

const logger = createLogger('MyTool');

registerTool(
  'myTool',
  'Description of what the tool does',
  'category',
  {
    // Parameter definitions
    param1: {
      type: 'string',
      required: true,
      description: 'Parameter description'
    }
  },
  async ({ param1 }) => {
    logger.info('Tool execution started', { param1 });
    
    try {
      const result = await performOperation(param1);
      logger.info('Tool execution completed', { param1, resultCount: result.length });
      return result;
    } catch (error) {
      logger.error('Tool execution failed', { 
        param1, 
        error: error instanceof Error ? error.message : String(error) 
      });
      throw error;
    }
  },
  {
    title: 'My Tool',
    annotations: { readOnlyHint: false }
  }
);
```

#### Using Retry Logic

```typescript
import { withRetry, isRetryableError } from './youtrack/retry.js';
import { createLogger } from './logging/logger.js';

const logger = createLogger('MyComponent');

async function fetchDataWithRetry() {
  return withRetry(
    async () => {
      // Your operation here
      const response = await fetch('https://api.example.com/data');
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      return response.json();
    },
    {
      maxAttempts: 3,
      initialDelay: 1000,
      shouldRetry: isRetryableError
    },
    logger
  );
}
```

## Documentation

- [Multi-Transport Setup Guide](docs/MULTI_TRANSPORT_SETUP.md) - Detailed setup for Kiro and ChatGPT
- [MCP Compliance Guide](docs/MCP_COMPLIANCE_GUIDE.md) - Type enforcement and validation
- [Tool Refactoring Migration](docs/TOOL_REFACTORING_MIGRATION.md) - Migration guide for tool updates
- [Field Naming Conventions](docs/FIELD_NAMING.md) - API field naming standards

## License

See [LICENSE](LICENSE) file for details.