# Bulk Update Troubleshooting Guide

## Overview

This guide helps diagnose and resolve common issues with the YouTrack MCP server's bulk update functionality.

## Common Issues

### Issue 1: Slow Performance

**Symptoms:**
- Bulk updates take longer than expected
- Throughput below 100 issues/sec
- Operations timing out

**Diagnostic Steps:**

1. **Check current configuration:**
```bash
# View active configuration in logs
npm start 2>&1 | grep "Bulk update configuration loaded"
```

2. **Measure actual performance:**
```bash
# Run benchmark
npx ts-node tests/performance/bulk-update-benchmark.ts
```

3. **Check network latency:**
```bash
# Test connection to YouTrack
curl -w "@-" -o /dev/null -s "$YT_BASE/api/admin/projects?top=1" <<'EOF'
    time_namelookup:  %{time_namelookup}\n
       time_connect:  %{time_connect}\n
    time_appconnect:  %{time_appconnect}\n
   time_pretransfer:  %{time_pretransfer}\n
      time_redirect:  %{time_redirect}\n
 time_starttransfer:  %{time_starttransfer}\n
                    ----------\n
         time_total:  %{time_total}\n
EOF
```

**Common Causes:**

1. **Network Latency**
   - High latency to YouTrack server
   - Network congestion
   - Proxy/firewall delays

   **Solution:**
   ```bash
   # Increase timeout if needed
   export STDIO_TIMEOUT=60000
   ```

2. **Low Concurrency**
   - Default concurrency too conservative
   - Not utilizing server capacity

   **Solution:**
   ```bash
   # Increase concurrency
   export BULK_UPDATE_MAX_CONCURRENT=15
   ```

3. **Small Batch Size**
   - Too many inter-batch delays
   - Inefficient batch processing

   **Solution:**
   ```bash
   # Increase batch size
   export BULK_UPDATE_BATCH_SIZE=75
   ```

4. **Cache Disabled**
   - Redundant metadata fetches
   - Unnecessary API calls

   **Solution:**
   ```bash
   # Enable caching
   export BULK_UPDATE_CACHE_TTL_MS=300000
   ```

5. **Detailed Response Format**
   - Large response payloads
   - Slow JSON parsing

   **Solution:**
   ```typescript
   // Use compact format
   {
     "responseFormat": "compact"
   }
   ```

**Verification:**
```bash
# Monitor improved performance
LOG_LEVEL=DEBUG npm start 2>&1 | grep "bulk.*completed"
```

### Issue 2: Rate Limiting Errors

**Symptoms:**
- HTTP 429 errors in logs
- Operations failing with "Too Many Requests"
- Automatic retries exhausted

**Log Example:**
```json
{
  "timestamp": "2025-01-15T10:30:45.123Z",
  "level": "ERROR",
  "message": "Bulk update failed",
  "component": "BulkUpdateOrchestrator",
  "error": "YouTrack API Error 429: Too Many Requests",
  "issueId": "TH-123"
}
```

**Diagnostic Steps:**

1. **Check rate limit headers:**
```bash
# View rate limit information
curl -I -H "Authorization: Bearer $YT_TOKEN" "$YT_BASE/api/admin/projects"
```

2. **Monitor request frequency:**
```bash
# Count requests per second
npm start 2>&1 | grep "YouTrack API request" | awk '{print $1}' | uniq -c
```

**Common Causes:**

1. **High Concurrency**
   - Too many simultaneous requests
   - Overwhelming server capacity

   **Solution:**
   ```bash
   # Reduce concurrency
   export BULK_UPDATE_MAX_CONCURRENT=5
   ```

2. **Short Inter-Batch Delay**
   - Not enough time between batches
   - Continuous high load

   **Solution:**
   ```bash
   # Increase delay between batches
   export BULK_UPDATE_INTER_BATCH_DELAY_MS=500
   ```

3. **Server Rate Limits**
   - YouTrack instance has strict limits
   - Shared server with other applications

   **Solution:**
   ```bash
   # Use conservative settings
   export BULK_UPDATE_MAX_CONCURRENT=5
   export BULK_UPDATE_INTER_BATCH_DELAY_MS=1000
   ```

**Verification:**
```bash
# Monitor for rate limit errors
npm start 2>&1 | grep "429"
```

### Issue 3: Memory Issues

**Symptoms:**
- High memory usage
- Out of memory errors
- Server crashes during bulk updates
- Memory growing continuously

**Log Example:**
```json
{
  "timestamp": "2025-01-15T10:30:45.123Z",
  "level": "ERROR",
  "message": "JavaScript heap out of memory",
  "component": "BulkUpdateOrchestrator"
}
```

**Diagnostic Steps:**

1. **Monitor memory usage:**
```bash
# Run with memory monitoring
node --expose-gc --max-old-space-size=4096 dist/mcp-multi-transport-server.js 2>&1 | grep "memory"
```

2. **Check heap size:**
```bash
# View heap statistics
node --expose-gc dist/mcp-multi-transport-server.js &
PID=$!
while kill -0 $PID 2>/dev/null; do
  kill -USR2 $PID
  sleep 5
done
```

**Common Causes:**

1. **Large Batch Size**
   - Processing too many issues at once
   - High memory per batch

   **Solution:**
   ```bash
   # Reduce batch size
   export BULK_UPDATE_BATCH_SIZE=25
   ```

2. **Large Cache**
   - Cache holding too much data
   - Not enough memory for cache

   **Solution:**
   ```bash
   # Reduce cache size
   export BULK_UPDATE_CACHE_MAX_SIZE=500
   ```

3. **Detailed Response Format**
   - Large response objects
   - High memory for JSON parsing

   **Solution:**
   ```typescript
   // Use compact format
   {
     "responseFormat": "compact"
   }
   ```

4. **Memory Leak**
   - Objects not being garbage collected
   - Accumulating references

   **Solution:**
   ```bash
   # Force garbage collection
   node --expose-gc --max-old-space-size=4096 dist/mcp-multi-transport-server.js
   ```

**Verification:**
```bash
# Monitor stable memory usage
node --expose-gc dist/mcp-multi-transport-server.js 2>&1 | grep "heap"
```

### Issue 4: Connection Errors

**Symptoms:**
- ECONNREFUSED errors
- ETIMEDOUT errors
- Connection pool exhausted warnings
- Intermittent failures

**Log Example:**
```json
{
  "timestamp": "2025-01-15T10:30:45.123Z",
  "level": "ERROR",
  "message": "Connection pool exhausted",
  "component": "ConnectionPool",
  "activeConnections": 10,
  "queuedRequests": 25
}
```

**Diagnostic Steps:**

1. **Test connectivity:**
```bash
# Verify YouTrack is accessible
curl -I "$YT_BASE"
```

2. **Check connection pool:**
```bash
# Monitor pool statistics
npm start 2>&1 | grep "connection.*pool"
```

**Common Causes:**

1. **Small Connection Pool**
   - Pool size smaller than concurrency
   - Not enough connections available

   **Solution:**
   ```bash
   # Increase pool size
   export BULK_UPDATE_POOL_SIZE=20
   ```

2. **Short Keep-Alive Timeout**
   - Connections closing too quickly
   - Frequent reconnections

   **Solution:**
   ```bash
   # Increase keep-alive timeout
   export BULK_UPDATE_KEEP_ALIVE_TIMEOUT_MS=120000
   ```

3. **Network Issues**
   - Unstable network connection
   - Firewall dropping connections

   **Solution:**
   ```bash
   # Check network stability
   ping -c 100 youtrack-server.com
   ```

4. **Server Connection Limits**
   - YouTrack server limiting connections
   - Too many clients connecting

   **Solution:**
   ```bash
   # Reduce concurrency
   export BULK_UPDATE_MAX_CONCURRENT=5
   ```

**Verification:**
```bash
# Monitor connection health
npm start 2>&1 | grep "connection.*established"
```

### Issue 5: Partial Failures

**Symptoms:**
- Some issues update successfully, others fail
- Inconsistent error messages
- Mixed success/failure results

**Log Example:**
```json
{
  "timestamp": "2025-01-15T10:30:45.123Z",
  "level": "WARN",
  "message": "Bulk update completed with failures",
  "component": "BulkUpdateOrchestrator",
  "successful": 45,
  "failed": 5,
  "total": 50
}
```

**Diagnostic Steps:**

1. **Check error details:**
```bash
# View failed issue details
npm start 2>&1 | grep "failed.*issueId"
```

2. **Analyze error patterns:**
```bash
# Group errors by type
npm start 2>&1 | grep "error" | jq -r '.error' | sort | uniq -c
```

**Common Causes:**

1. **Invalid Field Values**
   - Field values not valid for some issues
   - Project-specific constraints

   **Solution:**
   - Validate field values before bulk update
   - Check project field configurations
   - Use per-issue mode for different values

2. **Permission Issues**
   - Token lacks permissions for some issues
   - Project-specific access restrictions

   **Solution:**
   - Verify token permissions
   - Check project access rights
   - Use appropriate token for each project

3. **Issue State Constraints**
   - State transitions not allowed
   - Workflow restrictions

   **Solution:**
   - Check workflow rules
   - Update issues in correct order
   - Use state transition tool first

4. **Concurrent Modifications**
   - Issues being modified by other users
   - Version conflicts

   **Solution:**
   - Retry failed updates
   - Use optimistic locking
   - Coordinate with other users

**Verification:**
```bash
# Monitor success rate
npm start 2>&1 | grep "successful.*failed" | awk '{print $NF}'
```

### Issue 6: Cache Issues

**Symptoms:**
- Stale data being used
- Unexpected field values
- Cache hit rate very low
- Cache-related errors

**Log Example:**
```json
{
  "timestamp": "2025-01-15T10:30:45.123Z",
  "level": "WARN",
  "message": "Cache miss for project metadata",
  "component": "MetadataCache",
  "projectKey": "TH",
  "hitRate": 0.15
}
```

**Diagnostic Steps:**

1. **Check cache statistics:**
```bash
# View cache performance
npm start 2>&1 | grep "cache.*stats"
```

2. **Monitor cache hits/misses:**
```bash
# Track cache effectiveness
npm start 2>&1 | grep "cache.*hit\|cache.*miss" | wc -l
```

**Common Causes:**

1. **Short TTL**
   - Cache expiring too quickly
   - Frequent cache misses

   **Solution:**
   ```bash
   # Increase TTL
   export BULK_UPDATE_CACHE_TTL_MS=600000
   ```

2. **Small Cache Size**
   - Cache evicting entries too soon
   - Not enough space for all projects

   **Solution:**
   ```bash
   # Increase cache size
   export BULK_UPDATE_CACHE_MAX_SIZE=2000
   ```

3. **Rapidly Changing Metadata**
   - Project metadata changing frequently
   - Cache becoming stale

   **Solution:**
   ```bash
   # Reduce TTL or disable cache
   export BULK_UPDATE_CACHE_TTL_MS=60000
   # Or disable completely
   export BULK_UPDATE_CACHE_TTL_MS=0
   ```

4. **Cache Errors**
   - Cache operations failing
   - Falling back to direct API calls

   **Solution:**
   - Check logs for cache errors
   - Verify memory availability
   - Restart server to clear cache

**Verification:**
```bash
# Monitor improved cache hit rate
npm start 2>&1 | grep "cache.*hitRate"
```

### Issue 7: Configuration Not Applied

**Symptoms:**
- Environment variables not taking effect
- Configuration changes ignored
- Using default values despite overrides

**Diagnostic Steps:**

1. **Verify environment variables:**
```bash
# Check if variables are set
env | grep BULK_UPDATE
```

2. **Check startup logs:**
```bash
# View loaded configuration
npm start 2>&1 | grep "configuration loaded"
```

**Common Causes:**

1. **Variables Not Exported**
   - Variables set but not exported
   - Not available to Node.js process

   **Solution:**
   ```bash
   # Export variables
   export BULK_UPDATE_MAX_CONCURRENT=15
   ```

2. **Typos in Variable Names**
   - Incorrect variable name
   - Case sensitivity issues

   **Solution:**
   ```bash
   # Verify exact variable names
   echo $BULK_UPDATE_MAX_CONCURRENT
   ```

3. **Server Not Restarted**
   - Changes made after server started
   - Old configuration still active

   **Solution:**
   ```bash
   # Restart server
   pkill -f mcp-multi-transport-server
   npm start
   ```

4. **Tool-Level Overrides**
   - Tool parameters overriding environment variables
   - Unexpected precedence

   **Solution:**
   - Remove tool-level parameters
   - Check tool call parameters
   - Verify configuration precedence

**Verification:**
```bash
# Confirm configuration is active
npm start 2>&1 | head -50 | grep "config"
```

## Debugging Techniques

### Enable Debug Logging

Get detailed information about bulk update operations:

```bash
# Enable debug logging
LOG_LEVEL=DEBUG npm start 2>&1 | grep "bulk"
```

### Monitor Specific Components

Focus on particular components:

```bash
# Monitor orchestrator
npm start 2>&1 | grep "BulkUpdateOrchestrator"

# Monitor concurrency limiter
npm start 2>&1 | grep "ConcurrencyLimiter"

# Monitor batch processor
npm start 2>&1 | grep "BatchProcessor"

# Monitor connection pool
npm start 2>&1 | grep "ConnectionPool"

# Monitor metadata cache
npm start 2>&1 | grep "MetadataCache"
```

### Trace Individual Operations

Follow a specific bulk update operation:

```bash
# Generate unique operation ID and trace it
npm start 2>&1 | grep "operationId.*abc123"
```

### Analyze Performance

Measure performance characteristics:

```bash
# Extract timing information
npm start 2>&1 | grep "duration" | awk '{sum+=$NF; count++} END {print "Average:", sum/count, "ms"}'

# Count errors
npm start 2>&1 | grep "ERROR" | wc -l

# Calculate success rate
npm start 2>&1 | grep "successful\|failed" | tail -1
```

### Test Isolation

Isolate issues by testing components individually:

```bash
# Test with minimal batch
npx ts-node -e "
import { bulkUpdateIssues } from './dist/youtrack/issues.js';
bulkUpdateIssues({
  issueIds: ['TH-1'],
  fields: { State: 'Open' }
}, { responseFormat: 'compact', batchSize: 1, concurrency: 1 });
"
```

## Performance Profiling

### CPU Profiling

Identify CPU bottlenecks:

```bash
# Run with CPU profiler
node --prof dist/mcp-multi-transport-server.js

# Process profiler output
node --prof-process isolate-*.log > profile.txt
```

### Memory Profiling

Identify memory issues:

```bash
# Run with heap snapshots
node --expose-gc --inspect dist/mcp-multi-transport-server.js

# Connect Chrome DevTools to inspect memory
# chrome://inspect
```

### Network Profiling

Analyze network performance:

```bash
# Monitor network requests
npm start 2>&1 | grep "YouTrack API request" | awk '{print $NF}'

# Measure request latency
npm start 2>&1 | grep "request.*duration"
```

## Getting Help

### Collect Diagnostic Information

When reporting issues, include:

1. **Configuration:**
```bash
env | grep BULK_UPDATE
env | grep YT_
env | grep LOG_LEVEL
```

2. **Error Logs:**
```bash
npm start 2>&1 | grep "ERROR" | tail -50
```

3. **Performance Metrics:**
```bash
npx ts-node tests/performance/bulk-update-benchmark.ts
```

4. **System Information:**
```bash
node --version
npm --version
uname -a
```

### Support Channels

- GitHub Issues: Report bugs and feature requests
- Documentation: Review guides and API reference
- Community: Ask questions and share experiences

## Additional Resources

- [Configuration Guide](BULK_UPDATE_CONFIGURATION.md) - Environment variable reference
- [Performance Tuning Guide](BULK_UPDATE_PERFORMANCE.md) - Optimization strategies
- [API Documentation](../README.md) - Tool parameters and usage
