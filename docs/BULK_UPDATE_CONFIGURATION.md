# Bulk Update Configuration Guide

## Overview

The YouTrack MCP server's bulk update functionality includes performance optimizations that can be configured through environment variables. This guide explains all available configuration options and how to tune them for your specific use case.

## Environment Variables

### Concurrency Settings

#### `BULK_UPDATE_MAX_CONCURRENT`

Controls the maximum number of simultaneous API requests during bulk updates.

- **Type**: Integer
- **Default**: `10`
- **Valid Range**: `1` to `50`
- **Recommended**: `10` for most scenarios, `15-20` for high-throughput needs

**Example:**
```bash
export BULK_UPDATE_MAX_CONCURRENT=15
```

**Impact:**
- Higher values increase throughput but may overwhelm the YouTrack server
- Lower values are more conservative and prevent server overload
- Values above 20 may trigger rate limiting on some YouTrack instances

**When to Adjust:**
- Increase to 15-20 for large batches (200+ issues) on powerful servers
- Decrease to 5-8 if experiencing rate limiting or server errors
- Keep at default (10) for most production scenarios

### Batch Processing Settings

#### `BULK_UPDATE_BATCH_SIZE`

Controls how many issues are processed in each batch.

- **Type**: Integer
- **Default**: `50`
- **Valid Range**: `10` to `100`
- **Recommended**: `50` for balanced performance, `25` for memory-constrained environments

**Example:**
```bash
export BULK_UPDATE_BATCH_SIZE=50
```

**Impact:**
- Larger batches improve throughput but increase memory usage
- Smaller batches reduce memory footprint but add inter-batch delays
- Batch size affects total operation duration due to inter-batch delays

**When to Adjust:**
- Use 25-30 for memory-constrained environments
- Use 50-75 for high-throughput scenarios with ample memory
- Use 10-20 for testing or debugging individual batch behavior

#### `BULK_UPDATE_INTER_BATCH_DELAY_MS`

Controls the delay between processing consecutive batches.

- **Type**: Integer (milliseconds)
- **Default**: `200`
- **Valid Range**: `0` to `5000`
- **Recommended**: `200` for most scenarios, `500-1000` if experiencing rate limiting

**Example:**
```bash
export BULK_UPDATE_INTER_BATCH_DELAY_MS=200
```

**Impact:**
- Longer delays reduce server load but increase total operation time
- Shorter delays improve throughput but may trigger rate limiting
- Zero delay maximizes speed but may overwhelm the server

**When to Adjust:**
- Increase to 500-1000ms if experiencing rate limiting
- Decrease to 100ms for faster processing on powerful servers
- Set to 0 for maximum speed (use with caution)

### Caching Settings

#### `BULK_UPDATE_CACHE_TTL_MS`

Controls how long project metadata is cached before expiring.

- **Type**: Integer (milliseconds)
- **Default**: `300000` (5 minutes)
- **Valid Range**: `60000` (1 minute) to `3600000` (1 hour)
- **Recommended**: `300000` for most scenarios

**Example:**
```bash
export BULK_UPDATE_CACHE_TTL_MS=300000
```

**Impact:**
- Longer TTL reduces API calls but may serve stale data
- Shorter TTL ensures fresh data but increases API load
- Caching improves performance by 10-30% for repeated operations

**When to Adjust:**
- Increase to 600000ms (10 minutes) for stable projects
- Decrease to 60000ms (1 minute) for rapidly changing projects
- Disable caching by setting to 0 if metadata changes frequently

#### `BULK_UPDATE_CACHE_MAX_SIZE`

Controls the maximum number of cached entries.

- **Type**: Integer
- **Default**: `1000`
- **Valid Range**: `100` to `10000`
- **Recommended**: `1000` for most scenarios

**Example:**
```bash
export BULK_UPDATE_CACHE_MAX_SIZE=1000
```

**Impact:**
- Larger cache holds more projects but uses more memory
- Smaller cache reduces memory but may cause cache evictions
- Each entry uses approximately 1-5 KB of memory

**When to Adjust:**
- Increase to 5000-10000 for many projects (100+)
- Decrease to 100-500 for single-project deployments
- Monitor memory usage if increasing significantly

### Connection Pool Settings

#### `BULK_UPDATE_POOL_SIZE`

Controls the size of the HTTP connection pool.

- **Type**: Integer
- **Default**: `10`
- **Valid Range**: `5` to `50`
- **Recommended**: `10` for most scenarios

**Example:**
```bash
export BULK_UPDATE_POOL_SIZE=10
```

**Impact:**
- Larger pool supports more concurrent connections
- Smaller pool reduces resource usage
- Pool size should match or exceed concurrency limit

**When to Adjust:**
- Match to `BULK_UPDATE_MAX_CONCURRENT` value
- Increase if seeing connection pool exhaustion warnings
- Decrease for resource-constrained environments

#### `BULK_UPDATE_KEEP_ALIVE_TIMEOUT_MS`

Controls how long idle connections are kept alive.

- **Type**: Integer (milliseconds)
- **Default**: `60000` (1 minute)
- **Valid Range**: `10000` (10 seconds) to `600000` (10 minutes)
- **Recommended**: `60000` for most scenarios

**Example:**
```bash
export BULK_UPDATE_KEEP_ALIVE_TIMEOUT_MS=60000
```

**Impact:**
- Longer timeout keeps connections alive longer (reduces overhead)
- Shorter timeout releases connections faster (reduces resource usage)
- Keep-alive improves performance by reusing connections

**When to Adjust:**
- Increase to 300000ms (5 minutes) for frequent bulk operations
- Decrease to 30000ms (30 seconds) for infrequent operations
- Match to your YouTrack server's keep-alive settings

## Configuration Validation

The server validates all configuration values on startup. Invalid values will cause startup failure with clear error messages.

### Validation Rules

1. **Range Validation**: All numeric values must be within specified ranges
2. **Type Validation**: Values must be valid integers (no decimals)
3. **Dependency Validation**: Pool size should be >= concurrency limit
4. **Consistency Validation**: Related settings are checked for conflicts

### Validation Errors

**Example Error:**
```json
{
  "timestamp": "2025-01-15T10:30:45.123Z",
  "level": "ERROR",
  "message": "Configuration validation failed",
  "component": "ConfigValidator",
  "error": "BULK_UPDATE_MAX_CONCURRENT must be between 1 and 50, got: 75",
  "suggestions": [
    "Set BULK_UPDATE_MAX_CONCURRENT to a value between 1 and 50",
    "Recommended value: 10 for most scenarios",
    "Use 15-20 for high-throughput needs"
  ]
}
```

## Configuration Profiles

### Development Profile

Optimized for fast feedback and debugging:

```bash
export BULK_UPDATE_MAX_CONCURRENT=5
export BULK_UPDATE_BATCH_SIZE=10
export BULK_UPDATE_INTER_BATCH_DELAY_MS=500
export BULK_UPDATE_CACHE_TTL_MS=60000
export BULK_UPDATE_POOL_SIZE=5
```

**Characteristics:**
- Low concurrency for easier debugging
- Small batches for quick feedback
- Longer delays to avoid overwhelming dev server
- Short cache TTL for fresh data
- Small pool for resource efficiency

### Production Profile (Balanced)

Optimized for reliability and moderate throughput:

```bash
export BULK_UPDATE_MAX_CONCURRENT=10
export BULK_UPDATE_BATCH_SIZE=50
export BULK_UPDATE_INTER_BATCH_DELAY_MS=200
export BULK_UPDATE_CACHE_TTL_MS=300000
export BULK_UPDATE_POOL_SIZE=10
```

**Characteristics:**
- Default settings for balanced performance
- Moderate concurrency prevents server overload
- Standard batch size for good throughput
- Reasonable delays between batches
- 5-minute cache for good hit rate

### Production Profile (High Throughput)

Optimized for maximum performance on powerful servers:

```bash
export BULK_UPDATE_MAX_CONCURRENT=20
export BULK_UPDATE_BATCH_SIZE=50
export BULK_UPDATE_INTER_BATCH_DELAY_MS=100
export BULK_UPDATE_CACHE_TTL_MS=600000
export BULK_UPDATE_POOL_SIZE=20
```

**Characteristics:**
- High concurrency for maximum throughput
- Standard batch size for stability
- Minimal delays for speed
- Long cache TTL for fewer API calls
- Large pool to support high concurrency

### Production Profile (Memory Constrained)

Optimized for low memory usage:

```bash
export BULK_UPDATE_MAX_CONCURRENT=8
export BULK_UPDATE_BATCH_SIZE=25
export BULK_UPDATE_INTER_BATCH_DELAY_MS=300
export BULK_UPDATE_CACHE_TTL_MS=300000
export BULK_UPDATE_CACHE_MAX_SIZE=500
export BULK_UPDATE_POOL_SIZE=8
```

**Characteristics:**
- Moderate concurrency for stability
- Small batches reduce memory footprint
- Longer delays for resource management
- Standard cache TTL
- Smaller cache size for memory efficiency

## Runtime Configuration

### Tool-Level Overrides

The `bulkUpdateIssues` tool accepts optional parameters that override environment variables for a single operation:

```typescript
{
  "mode": "uniform",
  "issueIds": ["TH-1", "TH-2", "TH-3"],
  "fields": [{"name": "State", "value": "In Progress"}],
  "responseFormat": "compact",
  "batchSize": 25,
  "concurrency": 15
}
```

**Override Parameters:**
- `responseFormat`: `"compact"` or `"detailed"`
- `batchSize`: Override `BULK_UPDATE_BATCH_SIZE`
- `concurrency`: Override `BULK_UPDATE_MAX_CONCURRENT`

**Use Cases:**
- Test different configurations without restarting server
- Use different settings for different operations
- Temporarily adjust for specific workloads

### Configuration Precedence

Configuration values are applied in this order (highest to lowest priority):

1. **Tool-level parameters**: Passed in the tool call
2. **Environment variables**: Set in shell or .env file
3. **Default values**: Built-in defaults

## Monitoring Configuration

### Startup Logging

The server logs active configuration on startup:

```json
{
  "timestamp": "2025-01-15T10:30:45.123Z",
  "level": "INFO",
  "message": "Bulk update configuration loaded",
  "component": "ConfigValidator",
  "config": {
    "concurrency": {
      "maxConcurrent": 10
    },
    "batching": {
      "batchSize": 50,
      "interBatchDelayMs": 200
    },
    "caching": {
      "ttlMs": 300000,
      "maxSize": 1000
    },
    "connection": {
      "poolSize": 10,
      "keepAliveTimeoutMs": 60000
    }
  }
}
```

### Runtime Metrics

Monitor configuration effectiveness through metrics:

```bash
# View cache hit rate
npm start 2>&1 | grep "cache.*hit"

# Monitor queue depth
npm start 2>&1 | grep "queue.*depth"

# Check batch processing
npm start 2>&1 | grep "batch.*completed"
```

## Best Practices

### 1. Start with Defaults

Begin with default configuration and adjust based on observed performance:

```bash
# Use defaults initially
npm start
```

### 2. Monitor and Measure

Enable debug logging to understand performance characteristics:

```bash
LOG_LEVEL=DEBUG npm start 2>&1 | grep "bulk.*update"
```

### 3. Adjust Incrementally

Change one parameter at a time and measure impact:

```bash
# Test with increased concurrency
BULK_UPDATE_MAX_CONCURRENT=15 npm start
```

### 4. Document Changes

Keep a record of configuration changes and their effects:

```bash
# Create configuration file
cat > .env << EOF
# Bulk Update Configuration
# Increased concurrency for high-throughput scenario
BULK_UPDATE_MAX_CONCURRENT=15
BULK_UPDATE_BATCH_SIZE=50
EOF
```

### 5. Test Under Load

Validate configuration with realistic workloads:

```bash
# Run performance benchmark
npx ts-node tests/performance/bulk-update-benchmark.ts
```

## Troubleshooting

### Configuration Not Applied

**Symptoms**: Changes to environment variables have no effect

**Solutions:**
1. Restart the server after changing environment variables
2. Verify variables are exported: `echo $BULK_UPDATE_MAX_CONCURRENT`
3. Check for typos in variable names (case-sensitive)
4. Ensure no conflicting tool-level overrides

### Validation Errors on Startup

**Symptoms**: Server fails to start with configuration error

**Solutions:**
1. Check error message for specific validation failure
2. Verify values are within valid ranges
3. Ensure values are integers (no decimals)
4. Review configuration guide for correct values

### Performance Not Improving

**Symptoms**: Configuration changes don't improve performance

**Solutions:**
1. Verify configuration is actually applied (check startup logs)
2. Measure baseline performance before changes
3. Check for bottlenecks elsewhere (network, server capacity)
4. Review performance tuning guide for appropriate settings

### Memory Issues

**Symptoms**: High memory usage or out-of-memory errors

**Solutions:**
1. Reduce `BULK_UPDATE_BATCH_SIZE` to 25-30
2. Reduce `BULK_UPDATE_CACHE_MAX_SIZE` to 500
3. Reduce `BULK_UPDATE_MAX_CONCURRENT` to 5-8
4. Monitor memory with: `node --max-old-space-size=4096 dist/mcp-multi-transport-server.js`

## Additional Resources

- [Performance Tuning Guide](BULK_UPDATE_PERFORMANCE.md) - Detailed performance optimization
- [Troubleshooting Guide](BULK_UPDATE_TROUBLESHOOTING.md) - Common issues and solutions
- [API Documentation](../README.md) - Tool parameters and usage examples
