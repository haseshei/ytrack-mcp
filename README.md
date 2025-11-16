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

## Tools Overview

The YouTrack MCP Server provides 12 consolidated tools for managing issues, projects, time tracking, and workflows. This section focuses on the issue creation and linking tools.

### Performance Optimizations

The server includes advanced performance optimizations for bulk operations:

- **Controlled Concurrency**: Limits simultaneous API requests to prevent server overload (default: 10 concurrent)
- **Connection Pooling**: Reuses HTTP connections with keep-alive for reduced overhead
- **Batch Processing**: Divides large operations into manageable chunks (default: 50 issues per batch)
- **Metadata Caching**: Caches project metadata for 5 minutes to reduce redundant API calls
- **Response Optimization**: Compact response format reduces response size by 50-80%

**Performance Characteristics:**
- Small batches (< 50 issues): 200-400 issues/sec
- Medium batches (50-200 issues): 150-250 issues/sec
- Large batches (200-500 issues): 150-200 issues/sec
- Very large batches (500+ issues): 100-150 issues/sec

See [Performance Tuning Guide](docs/BULK_UPDATE_PERFORMANCE.md) for detailed optimization strategies.

### Issue Creation and Linking Tools

The server provides four tools for creating and linking issues, each with a specific purpose:

1. **createIssue** - Creates a single YouTrack issue
2. **bulkCreateIssues** - Creates multiple unrelated issues in one operation
3. **linkIssues** - Creates links between existing issues
4. **createIssuesWithHierarchy** - Creates issues with parent-child (subtask) relationships

### When to Use Each Tool

Use this decision tree to choose the right tool:

```
Do you need to create issues?
├─ YES
│  ├─ Creating just ONE issue?
│  │  └─ Use: createIssue
│  │
│  ├─ Creating MULTIPLE issues?
│  │  ├─ Do they have parent-child relationships?
│  │  │  ├─ YES (Epic with Tasks, Feature with subtasks)
│  │  │  │  └─ Use: createIssuesWithHierarchy
│  │  │  │
│  │  │  └─ NO (Independent bugs, tasks, stories)
│  │  │     └─ Use: bulkCreateIssues
│  │
│  └─ Issues already exist, need to link them?
│     └─ Use: linkIssues
│
└─ NO (Issues already exist)
   └─ Use: linkIssues
```

### Tool Examples

#### createIssue - Single Issue Creation

Creates a single YouTrack issue with specified properties.

```typescript
// Create a single bug report
{
  "project": "TH",
  "summary": "Login button not responding on mobile",
  "description": "When users tap the login button on iOS Safari, nothing happens",
  "type": "Bug",
  "priority": "Critical",
  "assignee": "john.doe"
}
```

#### bulkCreateIssues - Multiple Unrelated Issues

Creates multiple independent issues in one operation. Use this when issues have NO parent-child relationships.

**Example 1: Creating Multiple Bug Reports**
```typescript
{
  "project": "TH",
  "issues": [
    {
      "summary": "Login button not responding",
      "description": "Button doesn't respond to clicks",
      "type": "Bug",
      "priority": "Critical"
    },
    {
      "summary": "Search results pagination broken",
      "description": "Next page button shows error",
      "type": "Bug",
      "priority": "Major"
    },
    {
      "summary": "Profile image upload fails",
      "description": "Upload returns 500 error",
      "type": "Bug",
      "priority": "Normal"
    }
  ],
  "defaultAssignee": "qa-team"
}
```

**Example 2: Creating Multiple Tasks**
```typescript
{
  "project": "TH",
  "issues": [
    {
      "summary": "Update dependencies to latest versions",
      "type": "Task",
      "estimate": 2
    },
    {
      "summary": "Review security audit findings",
      "type": "Task",
      "estimate": 4
    },
    {
      "summary": "Update API documentation",
      "type": "Task",
      "estimate": 3
    }
  ]
}
```

**Response Format:**
```json
{
  "created": [
    {
      "id": "2-123",
      "idReadable": "TH-123",
      "summary": "Login button not responding",
      "url": "https://youtrack.example.com/issue/TH-123"
    },
    {
      "id": "2-124",
      "idReadable": "TH-124",
      "summary": "Search results pagination broken",
      "url": "https://youtrack.example.com/issue/TH-124"
    }
  ],
  "failed": [],
  "summary": {
    "totalIssues": 3,
    "successfulIssues": 3,
    "failedIssues": 0
  }
}
```

#### linkIssues - Link Existing Issues

Creates links between issues that already exist. Supports all YouTrack link types.

**Example 1: Creating Subtask Links**
```typescript
{
  "project": "TH",
  "links": [
    {
      "from": "TH-124",
      "to": "TH-123",
      "type": "Subtask"
    },
    {
      "from": "TH-125",
      "to": "TH-123",
      "type": "Subtask"
    }
  ]
}
```

**Example 2: Creating Dependency Links**
```typescript
{
  "project": "TH",
  "links": [
    {
      "from": "TH-130",
      "to": "TH-128",
      "type": "Depends",
      "direction": "outward"
    },
    {
      "from": "TH-131",
      "to": "TH-128",
      "type": "Depends",
      "direction": "outward"
    }
  ]
}
```

**Example 3: Mixed Link Types**
```typescript
{
  "project": "TH",
  "links": [
    {
      "from": "TH-140",
      "to": "TH-135",
      "type": "Subtask"
    },
    {
      "from": "TH-141",
      "to": "TH-142",
      "type": "Relates"
    },
    {
      "from": "TH-143",
      "to": "TH-144",
      "type": "Duplicates"
    }
  ]
}
```

**Response Format:**
```json
{
  "links": [
    {
      "from": "TH-124",
      "to": "TH-123",
      "type": "Subtask",
      "status": "created"
    },
    {
      "from": "TH-125",
      "to": "TH-123",
      "type": "Subtask",
      "status": "created"
    }
  ],
  "summary": {
    "totalLinks": 2,
    "successfulLinks": 2,
    "failedLinks": 0
  },
  "configurationIssues": {
    "missingLinkTypes": [],
    "invalidIssueIds": []
  }
}
```

#### createIssuesWithHierarchy - Issues with Parent-Child Relationships

Creates issues with parent-child (subtask) relationships. Use this when you need structured work like Epics with Tasks.

**Example 1: Epic with Child Tasks (Index References)**
```typescript
{
  "project": "TH",
  "issues": [
    {
      "summary": "User Authentication System",
      "description": "Implement complete authentication system",
      "type": "Epic"
    },
    {
      "summary": "Design login UI",
      "description": "Create mockups and design system",
      "type": "Task",
      "parent": "0",
      "estimate": 8
    },
    {
      "summary": "Implement JWT authentication",
      "description": "Backend authentication logic",
      "type": "Task",
      "parent": "0",
      "estimate": 16
    },
    {
      "summary": "Add password reset flow",
      "description": "Email-based password reset",
      "type": "Task",
      "parent": "0",
      "estimate": 12
    }
  ],
  "defaultAssignee": "dev-team"
}
```

**Example 2: Feature with Subtasks (Summary References)**
```typescript
{
  "project": "TH",
  "issues": [
    {
      "summary": "Payment Integration",
      "description": "Integrate Stripe payment processing",
      "type": "Feature"
    },
    {
      "summary": "Set up Stripe account",
      "type": "Task",
      "parent": "Payment Integration",
      "estimate": 2
    },
    {
      "summary": "Implement payment API",
      "type": "Task",
      "parent": "Payment Integration",
      "estimate": 16
    },
    {
      "summary": "Add payment UI components",
      "type": "Task",
      "parent": "Payment Integration",
      "estimate": 12
    },
    {
      "summary": "Test payment flows",
      "type": "Task",
      "parent": "Payment Integration",
      "estimate": 8
    }
  ]
}
```

**Example 3: Multi-Level Hierarchy**
```typescript
{
  "project": "TH",
  "issues": [
    {
      "summary": "Mobile App Release",
      "type": "Epic"
    },
    {
      "summary": "iOS Development",
      "type": "Feature",
      "parent": "0"
    },
    {
      "summary": "Android Development",
      "type": "Feature",
      "parent": "0"
    },
    {
      "summary": "Implement iOS login screen",
      "type": "Task",
      "parent": "iOS Development",
      "estimate": 8
    },
    {
      "summary": "Implement Android login screen",
      "type": "Task",
      "parent": "Android Development",
      "estimate": 8
    }
  ]
}
```

**Response Format:**
```json
{
  "created": [
    {
      "id": "2-150",
      "idReadable": "TH-150",
      "summary": "User Authentication System",
      "url": "https://youtrack.example.com/issue/TH-150"
    },
    {
      "id": "2-151",
      "idReadable": "TH-151",
      "summary": "Design login UI",
      "url": "https://youtrack.example.com/issue/TH-151",
      "parent": "TH-150"
    },
    {
      "id": "2-152",
      "idReadable": "TH-152",
      "summary": "Implement JWT authentication",
      "url": "https://youtrack.example.com/issue/TH-152",
      "parent": "TH-150"
    }
  ],
  "failed": [],
  "hierarchy": {
    "TH-150": ["TH-151", "TH-152", "TH-153"]
  },
  "links": [
    {
      "from": "TH-151",
      "to": "TH-150",
      "status": "created"
    },
    {
      "from": "TH-152",
      "to": "TH-150",
      "status": "created"
    },
    {
      "from": "TH-153",
      "to": "TH-150",
      "status": "created"
    }
  ],
  "summary": {
    "totalIssues": 4,
    "successfulIssues": 4,
    "failedIssues": 0,
    "hierarchyLinks": 3
  }
}
```

### YouTrack Link Types

YouTrack supports various link types for establishing relationships between issues:

#### Standard Link Types

| Link Type | Description | Example Use Case |
|-----------|-------------|------------------|
| **Subtask** | Parent-child relationship | Epic → Tasks, Feature → Subtasks |
| **Depends** | Dependency relationship | Task A depends on Task B completion |
| **Relates** | General relationship | Related bugs, connected features |
| **Duplicates** | Duplicate issue | Mark duplicate bug reports |
| **Parent for** | Inverse of Subtask | Parent issue for child tasks |
| **is required for** | Inverse of Depends | Task B is required for Task A |

#### Link Direction

Links have direction that determines the relationship:

- **Outward**: `from` issue links TO `to` issue
  - Example: "TH-124 is subtask of TH-123" (child → parent)
  
- **Inward**: `to` issue links TO `from` issue
  - Example: "TH-123 is parent for TH-124" (parent → child)

**Subtask Link Direction:**
```typescript
// Child is subtask of parent (most common)
{
  "from": "TH-124",  // child
  "to": "TH-123",    // parent
  "type": "Subtask",
  "direction": "outward"  // default
}

// Parent is parent for child (alternative)
{
  "from": "TH-123",  // parent
  "to": "TH-124",    // child
  "type": "Parent for",
  "direction": "outward"
}
```

**Dependency Link Direction:**
```typescript
// TH-130 depends on TH-128
{
  "from": "TH-130",
  "to": "TH-128",
  "type": "Depends",
  "direction": "outward"
}

// TH-128 is required for TH-130
{
  "from": "TH-128",
  "to": "TH-130",
  "type": "is required for",
  "direction": "outward"
}
```

#### Custom Link Types

Projects can define custom link types. Check your project configuration for available types:

```typescript
// Example custom link types
{
  "from": "TH-200",
  "to": "TH-201",
  "type": "Blocks"  // Custom: this issue blocks another
}

{
  "from": "TH-202",
  "to": "TH-203",
  "type": "Implements"  // Custom: implements a requirement
}
```

### Common Scenarios

#### Scenario 1: Sprint Planning

Create a sprint's worth of work items:

```typescript
// Use bulkCreateIssues for independent tasks
{
  "project": "TH",
  "issues": [
    {
      "summary": "Fix login validation bug",
      "type": "Bug",
      "priority": "Critical",
      "estimate": 4
    },
    {
      "summary": "Update user profile UI",
      "type": "Task",
      "priority": "Normal",
      "estimate": 8
    },
    {
      "summary": "Add email notifications",
      "type": "Feature",
      "priority": "Normal",
      "estimate": 16
    }
  ],
  "defaultAssignee": "sprint-team"
}
```

#### Scenario 2: Feature Development

Create a feature with subtasks:

```typescript
// Use createIssuesWithHierarchy for structured work
{
  "project": "TH",
  "issues": [
    {
      "summary": "Search Functionality",
      "description": "Add full-text search to the application",
      "type": "Feature"
    },
    {
      "summary": "Design search UI",
      "type": "Task",
      "parent": "0",
      "estimate": 8
    },
    {
      "summary": "Implement search backend",
      "type": "Task",
      "parent": "0",
      "estimate": 16
    },
    {
      "summary": "Add search filters",
      "type": "Task",
      "parent": "0",
      "estimate": 12
    },
    {
      "summary": "Write search tests",
      "type": "Task",
      "parent": "0",
      "estimate": 8
    }
  ]
}
```

#### Scenario 3: Bug Triage

Create multiple bug reports and link related ones:

```typescript
// Step 1: Create bugs with bulkCreateIssues
{
  "project": "TH",
  "issues": [
    {
      "summary": "Login fails on Safari",
      "type": "Bug",
      "priority": "Critical"
    },
    {
      "summary": "Login fails on Firefox",
      "type": "Bug",
      "priority": "Critical"
    },
    {
      "summary": "Session timeout too short",
      "type": "Bug",
      "priority": "Normal"
    }
  ]
}

// Step 2: Link related bugs with linkIssues
{
  "project": "TH",
  "links": [
    {
      "from": "TH-201",
      "to": "TH-200",
      "type": "Relates"
    },
    {
      "from": "TH-202",
      "to": "TH-200",
      "type": "Relates"
    }
  ]
}
```

#### Scenario 4: Release Planning

Create an epic with features and tasks:

```typescript
{
  "project": "TH",
  "issues": [
    {
      "summary": "Q1 2024 Release",
      "description": "Major release with new features",
      "type": "Epic"
    },
    {
      "summary": "User Authentication",
      "type": "Feature",
      "parent": "0"
    },
    {
      "summary": "Payment Integration",
      "type": "Feature",
      "parent": "0"
    },
    {
      "summary": "Implement OAuth login",
      "type": "Task",
      "parent": "User Authentication",
      "estimate": 16
    },
    {
      "summary": "Add two-factor auth",
      "type": "Task",
      "parent": "User Authentication",
      "estimate": 12
    },
    {
      "summary": "Integrate Stripe",
      "type": "Task",
      "parent": "Payment Integration",
      "estimate": 20
    },
    {
      "summary": "Add payment UI",
      "type": "Task",
      "parent": "Payment Integration",
      "estimate": 16
    }
  ]
}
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

#### Bulk Update Performance Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `BULK_UPDATE_MAX_CONCURRENT` | `10` | Maximum simultaneous API requests (1-50) |
| `BULK_UPDATE_BATCH_SIZE` | `50` | Issues per batch (10-100) |
| `BULK_UPDATE_INTER_BATCH_DELAY_MS` | `200` | Delay between batches in milliseconds (0-5000) |
| `BULK_UPDATE_CACHE_TTL_MS` | `300000` | Metadata cache TTL in milliseconds (60000-3600000) |
| `BULK_UPDATE_CACHE_MAX_SIZE` | `1000` | Maximum cached entries (100-10000) |
| `BULK_UPDATE_POOL_SIZE` | `10` | HTTP connection pool size (5-50) |
| `BULK_UPDATE_KEEP_ALIVE_TIMEOUT_MS` | `60000` | Connection keep-alive timeout (10000-600000) |

**Configuration Profiles:**

```bash
# Development (fast feedback, easy debugging)
export BULK_UPDATE_MAX_CONCURRENT=5
export BULK_UPDATE_BATCH_SIZE=10

# Production Balanced (default, recommended)
export BULK_UPDATE_MAX_CONCURRENT=10
export BULK_UPDATE_BATCH_SIZE=50

# Production High Throughput (powerful servers)
export BULK_UPDATE_MAX_CONCURRENT=20
export BULK_UPDATE_BATCH_SIZE=50
export BULK_UPDATE_INTER_BATCH_DELAY_MS=100

# Memory Constrained (low resource usage)
export BULK_UPDATE_MAX_CONCURRENT=8
export BULK_UPDATE_BATCH_SIZE=25
export BULK_UPDATE_CACHE_MAX_SIZE=500
```

See [Configuration Guide](docs/BULK_UPDATE_CONFIGURATION.md) for detailed configuration options.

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

#### Bulk Update Performance Issues

**Symptoms**: Slow bulk updates, rate limiting, memory issues

**Solutions**:

1. **Slow Performance (< 100 issues/sec)**:
```bash
# Use compact response format in tool call
# "responseFormat": "compact"

# Increase concurrency
export BULK_UPDATE_MAX_CONCURRENT=15

# Enable caching
export BULK_UPDATE_CACHE_TTL_MS=300000
```

2. **Rate Limiting (HTTP 429 errors)**:
```bash
# Reduce concurrency
export BULK_UPDATE_MAX_CONCURRENT=5

# Increase inter-batch delay
export BULK_UPDATE_INTER_BATCH_DELAY_MS=500
```

3. **Memory Issues**:
```bash
# Reduce batch size
export BULK_UPDATE_BATCH_SIZE=25

# Use compact response format
# Reduce cache size
export BULK_UPDATE_CACHE_MAX_SIZE=500
```

4. **Connection Errors**:
```bash
# Increase connection pool
export BULK_UPDATE_POOL_SIZE=20

# Increase keep-alive timeout
export BULK_UPDATE_KEEP_ALIVE_TIMEOUT_MS=120000
```

See [Troubleshooting Guide](docs/BULK_UPDATE_TROUBLESHOOTING.md) for detailed solutions.

### Performance Monitoring

```bash
# Enable debug logging for performance analysis
LOG_LEVEL=DEBUG npm start 2>&1 | grep -E "(started|completed|duration)"

# Monitor bulk update performance
npm start 2>&1 | grep "bulk.*update"

# Check cache hit rate
npm start 2>&1 | grep "cache.*hit"

# Monitor queue depth
npm start 2>&1 | grep "queue.*depth"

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

### Bulk Update Tool

The `bulkUpdateIssues` tool supports performance tuning through optional parameters:

#### Basic Usage

```typescript
{
  "mode": "uniform",
  "issueIds": ["TH-1", "TH-2", "TH-3"],
  "fields": [
    {"name": "State", "value": "In Progress"},
    {"name": "Priority", "value": "Critical"}
  ]
}
```

#### Performance Tuning Parameters

```typescript
{
  "mode": "uniform",
  "issueIds": ["TH-1", "TH-2", ...],  // 100+ issues
  "fields": [...],
  "responseFormat": "compact",  // Reduces response size by 50-80%
  "batchSize": 50,              // Override default batch size
  "concurrency": 15             // Override default concurrency
}
```

**Response Format Options:**
- `"detailed"` (default): Returns full issue objects with all fields
- `"compact"`: Returns only issueId and status (faster, smaller response)

**Performance Impact:**
- Compact format: 10-70% throughput improvement depending on batch size
- Custom batch size: Tune memory usage vs. throughput
- Custom concurrency: Balance server load vs. speed

**Example Response (Compact):**
```json
{
  "successful": [
    {"issueId": "TH-1"},
    {"issueId": "TH-2"}
  ],
  "failed": [
    {"issueId": "TH-3", "error": "Invalid state transition"}
  ],
  "summary": {
    "total": 3,
    "succeeded": 2,
    "failed": 1,
    "duration": 245
  }
}
```

See [Performance Tuning Guide](docs/BULK_UPDATE_PERFORMANCE.md) for optimization strategies.

## Documentation

- [Multi-Transport Setup Guide](docs/MULTI_TRANSPORT_SETUP.md) - Detailed setup for Kiro and ChatGPT
- [MCP Compliance Guide](docs/MCP_COMPLIANCE_GUIDE.md) - Type enforcement and validation
- [Bulk Update Configuration](docs/BULK_UPDATE_CONFIGURATION.md) - Environment variable reference
- [Bulk Update Performance](docs/BULK_UPDATE_PERFORMANCE.md) - Performance tuning strategies
- [Bulk Update Troubleshooting](docs/BULK_UPDATE_TROUBLESHOOTING.md) - Common issues and solutions
- [Field Naming Conventions](docs/FIELD_NAMING.md) - API field naming standards

## License

See [LICENSE](LICENSE) file for details.