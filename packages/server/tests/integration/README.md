# Integration Tests

This directory contains integration tests for the YouTrack MCP Server. These tests verify that different components work together correctly and that the server complies with the MCP protocol specification.

## Test Files

### Protocol Compliance Tests

- **mcp-compliance.test.ts**: Tests MCP protocol compliance including initialization, tool listing, tool execution, and response format validation.

### Transport Tests

- **http-basic.test.ts**: Tests HTTP transport functionality including health checks, service discovery, CORS, and MCP over HTTP.
- **transport-simple.test.ts**: Tests transport manager functionality including registration, lifecycle management, and statistics.
- **stdio-transport.test.ts**: Tests stdio transport functionality (when included).

### Tool Tests

- **consolidated-tools.test.ts**: Tests all registered tools to ensure they work correctly with the MCP protocol.
- **refactored-tools.test.ts**: Tests tool discovery and registration after refactoring.
- **refactored-tools-functional.test.ts**: Tests functional behavior of refactored tools.
- **refactored-tools-validation.test.ts**: Tests validation logic in refactored tools.

### Configuration and Reliability Tests

- **retry-and-logging.test.ts**: Tests retry logic with exponential backoff and structured logging integration. Verifies:
  - Retry behavior for transient failures
  - Exponential backoff with jitter
  - Error classification (retryable vs non-retryable)
  - Structured logging output
  - Integration with configuration constants

## Configuration Module Integration

All integration tests have been updated to use the centralized configuration module:

- **TIMEOUTS**: Used for operation timeouts, server startup, and API request timeouts
- **NETWORK**: Used for HTTP server configuration (ports, hosts)
- **RETRY**: Used for retry logic configuration
- **LIMITS**: Used for pagination and query limits

### Example Usage

```typescript
import { TIMEOUTS, NETWORK } from '../../src/config/constants.js';

const httpTransport = new HTTPTransport({
  type: TransportType.HTTP,
  port: 0,
  host: 'localhost',
  timeout: TIMEOUTS.DEFAULT_OPERATION, // Instead of hardcoded 5000
  // ...
});
```

## Retry Logic Testing

The `retry-and-logging.test.ts` file provides comprehensive testing of:

1. **Basic Retry Behavior**
   - Success on first attempt
   - Retry on transient failures
   - Exhausting retry attempts
   - Using default configuration

2. **Error Classification**
   - Network errors (ECONNREFUSED, ETIMEDOUT, etc.)
   - Server errors (5xx status codes)
   - Rate limiting (429)
   - Client errors (4xx - not retryable)

3. **Exponential Backoff**
   - Delay calculation
   - Jitter application
   - Max delay cap
   - Backoff multiplier

4. **Structured Logging Integration**
   - Log level filtering
   - JSON-formatted output
   - Context inclusion
   - Retry attempt logging

## Running Tests

### Run All Integration Tests

```bash
npm test
```

### Run Specific Test Suite

```bash
npx vitest tests/integration/mcp-compliance.test.ts --run
npx vitest tests/integration/http-basic.test.ts --run
npx vitest tests/integration/retry-and-logging.test.ts --run
```

### Run with Output Limiting

```bash
npx vitest tests/integration/transport-simple.test.ts --run 2>&1 | head -150
```

## Test Configuration

Tests are configured in `vitest.config.ts` with:

- **Timeout**: 30 seconds for test execution
- **Environment**: Node.js
- **Pool**: Single-threaded for consistency
- **Include**: Specific integration test patterns

## Mock Environment

Integration tests use mocked YouTrack API responses provided by `tests/helpers/mock-youtrack.ts`. This allows tests to run without a live YouTrack instance.

## Structured Logging in Tests

Tests create loggers with appropriate log levels to reduce noise:

```typescript
const logger = createLogger('MCPProtocol', LogLevel.ERROR);
```

This ensures only errors are logged during test execution, making test output cleaner and easier to read.

## Best Practices

1. **Use Configuration Constants**: Always import and use constants from `src/config/constants.ts` instead of hardcoding values.

2. **Test Isolation**: Each test should be independent and not rely on state from other tests.

3. **Cleanup**: Use `afterEach` hooks to clean up resources (stop transports, restore mocks).

4. **Minimal Logging**: Use ERROR or WARN log levels in tests to reduce noise.

5. **Timeout Handling**: Use appropriate timeouts for async operations to prevent hanging tests.

6. **Error Testing**: Test both success and failure paths, including edge cases.

## Coverage

Integration tests cover:

- ✅ MCP protocol compliance
- ✅ Transport layer functionality (HTTP, stdio)
- ✅ Tool registration and execution
- ✅ Error handling and validation
- ✅ Retry logic with exponential backoff
- ✅ Structured logging
- ✅ Configuration module integration
- ✅ Response format validation
- ✅ Pagination and cursor handling
- ✅ Concurrent request handling

## Future Improvements

- Add tests for WebSocket transport when implemented
- Add performance benchmarks
- Add load testing for concurrent requests
- Add integration tests with real YouTrack instance (optional)
- Add tests for configuration validation
