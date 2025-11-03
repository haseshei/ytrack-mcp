# YouTrack MCP Server - Multi-Transport Architecture

A Model Context Protocol (MCP) server with strict type enforcement and multi-transport support for YouTrack integration. Prevents validation errors like "Expected object, received array" while providing seamless integration for both Kiro IDE (stdio) and ChatGPT (HTTP).

## Key Features

- **Strict Type Enforcement**: Prevents "Expected object, received array" validation errors
- **Multi-Transport Support**: Concurrent stdio (Kiro) and HTTP (ChatGPT) integration
- **12 Consolidated Tools**: Streamlined from 40+ tools with unified functionality
- **MCP 2025-06-18 Compliance**: Full specification compliance with enhanced validation
- **Automatic Type Correction**: Arrays automatically wrapped in objects for structuredContent
- **Comprehensive Error Handling**: Structured errors with suggestions and debugging context

## Architecture Overview

The multi-transport architecture with strict type enforcement consists of several key components:

```
┌─────────────────────────────────────────────────────────┐
│                    MCP Tool Layer                       │
│              (12 Consolidated Tools)                    │
├─────────────────────────────────────────────────────────┤
│                 MCP Protocol Layer                      │
│            (JSON-RPC 2.0 Message Handling)             │
├─────────────────────────────────────────────────────────┤
│                 Transport Manager                       │
│              (Lifecycle & Configuration)                │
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

## Components

### 1. Transport Manager (`TransportManager`)
- Manages multiple transport protocols concurrently
- Handles transport lifecycle (start/stop/restart)
- Provides monitoring and statistics
- Supports graceful shutdown

### 2. Stdio Transport (`StdioTransport`)
- JSON-RPC 2.0 over stdin/stdout
- Optimized for Kiro IDE integration
- Handles process termination signals gracefully
- Supports buffered message processing

### 3. HTTP Transport (`HTTPTransport`)
- JSON-RPC 2.0 over HTTP
- CORS support for web integration
- Streaming capabilities for real-time responses
- Rate limiting and connection management

### 4. MCP Protocol Handler (`MCPProtocolHandler`)
- Shared protocol implementation
- Handles all MCP methods (initialize, tools/list, tools/call, etc.)
- Consistent error handling across transports
- Tool invocation and response formatting

## Usage

### Starting the Multi-Transport Server

```bash
# Start with both transports (default)
npm run mcp-multi

# Start with stdio only (for Kiro)
npm run mcp-stdio

# Start with HTTP only (for ChatGPT)
npm run mcp-http
```

### Environment Variables

#### General Configuration
- `STDIO_ENABLED`: Enable/disable stdio transport (default: true)
- `HTTP_ENABLED`: Enable/disable HTTP transport (default: true)
- `LOG_LEVEL`: Logging level - error, warn, info, debug (default: info)
- `LOG_REQUESTS`: Log request bodies (default: false)
- `LOG_RESPONSES`: Log response bodies (default: false)

#### Stdio Transport
- `STDIO_TIMEOUT`: Operation timeout in milliseconds (default: 30000)
- `STDIO_BUFFER_SIZE`: Buffer size in bytes (default: 1048576)
- `STDIO_ENCODING`: Text encoding (default: utf8)

#### HTTP Transport
- `HTTP_PORT`: Server port (default: 3000)
- `HTTP_HOST`: Server host (default: 0.0.0.0)
- `HTTP_TIMEOUT`: Operation timeout in milliseconds (default: 30000)
- `HTTP_MAX_CONNECTIONS`: Maximum concurrent connections (default: 100)

#### CORS Configuration
- `CORS_ORIGIN`: Allowed origins, comma-separated or * (default: *)
- `CORS_METHODS`: Allowed methods, comma-separated (default: GET,POST,OPTIONS)
- `CORS_CREDENTIALS`: Enable credentials (default: false)

#### Streaming Support
- `STREAMING_ENABLED`: Enable HTTP streaming (default: false)
- `STREAMING_HEARTBEAT`: Heartbeat interval in milliseconds (default: 30000)

### Configuration Presets

The server includes several configuration presets:

#### Development
```bash
LOG_LEVEL=debug LOG_REQUESTS=true LOG_RESPONSES=true npm run mcp-multi
```

#### Production
```bash
LOG_LEVEL=warn CORS_ORIGIN=https://chatgpt.com RATE_LIMIT_ENABLED=true npm run mcp-multi
```

#### Kiro Only
```bash
STDIO_ENABLED=true HTTP_ENABLED=false npm run mcp-multi
```

#### ChatGPT Only
```bash
STDIO_ENABLED=false HTTP_ENABLED=true STREAMING_ENABLED=true npm run mcp-multi
```

## Transport-Specific Features

### Stdio Transport (Kiro Integration)
- **Connection**: Single persistent connection via stdin/stdout
- **Protocol**: JSON-RPC 2.0 messages separated by newlines
- **Lifecycle**: Handles process signals (SIGINT, SIGTERM, SIGHUP)
- **Buffering**: Configurable buffer size for large messages
- **Error Handling**: Graceful error responses with proper JSON-RPC format

### HTTP Transport (ChatGPT Integration)
- **Connection**: Multiple concurrent HTTP connections
- **Protocol**: JSON-RPC 2.0 over HTTP POST requests
- **Endpoints**:
  - `POST /mcp` - Main MCP endpoint
  - `GET /health` - Health check
  - `GET /` - Service discovery
  - `GET /stream` - Streaming endpoint (if enabled)
- **Features**:
  - CORS support for web integration
  - Connection tracking and statistics
  - Optional rate limiting
  - Streaming responses for real-time updates

## Monitoring and Statistics

The transport manager provides comprehensive monitoring:

```javascript
// Get server status
const status = transportManager.getStatus();
console.log(`Active transports: ${status.activeTransports}`);

// Get transport statistics
const stats = transportManager.getAllStats();
console.log(`HTTP connections: ${stats.http.connectionsActive}`);
console.log(`Messages processed: ${stats.stdio.messagesReceived}`);
```

### Available Metrics
- **Connections**: Total and active connection counts
- **Messages**: Received and sent message counts
- **Errors**: Total error count and last error details
- **Uptime**: Transport uptime in milliseconds
- **Performance**: Message processing times and throughput

## Error Handling

The multi-transport architecture includes comprehensive error handling:

### Transport-Level Errors
- Connection failures
- Invalid message format
- Timeout errors
- Configuration errors

### Protocol-Level Errors
- JSON-RPC 2.0 compliance
- MCP specification adherence
- Tool execution errors
- Parameter validation

### Error Response Format
All errors are returned in MCP-compliant format:

```json
{
  "jsonrpc": "2.0",
  "id": 123,
  "error": {
    "code": -32000,
    "message": "Error description",
    "data": {
      "type": "TRANSPORT_ERROR",
      "details": {},
      "suggestions": []
    }
  }
}
```

## Graceful Shutdown

The server supports graceful shutdown with configurable timeout:

```javascript
// Graceful shutdown with 10-second timeout
await transportManager.gracefulShutdown(10000);
```

### Shutdown Process
1. Stop accepting new connections
2. Complete processing of active requests
3. Close transport connections
4. Clean up resources
5. Exit process

## Testing

### Unit Tests
```bash
# Test transport architecture
npm test -- tests/integration/transport-simple.test.ts
```

### Integration Tests
```bash
# Test with mock YouTrack environment
YT_BASE=http://test YT_TOKEN=test node dist/mcp-multi-transport-server.js
```

### Manual Testing

#### Stdio Transport (Kiro)
```bash
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | npm run mcp-stdio
```

#### HTTP Transport (ChatGPT)
```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Benefits

### For Kiro Integration
- **Native stdio support**: Seamless IDE integration
- **Fast response times**: Optimized for IDE performance
- **Reliable connection**: Robust stdio handling and lifecycle management

### For ChatGPT Integration
- **HTTP compatibility**: Web-compatible communication protocol
- **Streaming support**: Real-time response streaming
- **CORS support**: Proper web integration with cross-origin support

### For Developers
- **Unified codebase**: Single implementation for multiple platforms
- **Consistent behavior**: Same tools and responses across all transports
- **Easy maintenance**: Centralized protocol handling and error management
- **Flexible deployment**: Support for different deployment scenarios

### For Operations
- **Concurrent operation**: Both transports run simultaneously
- **Independent configuration**: Transport-specific settings
- **Comprehensive monitoring**: Detailed statistics and health checks
- **Graceful shutdown**: Clean process termination

## Future Enhancements

### Planned Features
- WebSocket transport for real-time bidirectional communication
- Transport-specific authentication and authorization
- Advanced rate limiting and throttling
- Message queuing and persistence
- Load balancing across multiple server instances

### Configuration Improvements
- Dynamic configuration updates without restart
- Configuration validation and schema
- Environment-specific configuration profiles
- Configuration management UI

### Monitoring Enhancements
- Prometheus metrics export
- Health check endpoints with detailed diagnostics
- Performance profiling and optimization
- Alerting and notification system