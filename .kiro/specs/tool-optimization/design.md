# Design Document

## Overview

The current YouTrack MCP server has 40+ tools across 7 categories, creating excessive complexity for AI assistants. Additionally, it only supports stdio transport, limiting integration options. This design consolidates functionality into 12 essential tools that cover all core YouTrack operations while eliminating redundancy, improving usability, optimizing responses for ChatGPT's structured content requirements, and implementing multi-transport support with stdio for Kiro and streaming HTTP for ChatGPT.

## Architecture

### Multi-Transport Architecture

The server will implement a layered architecture supporting multiple transport protocols:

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

**Transport Specifications:**
- **Stdio Transport**: JSON-RPC 2.0 over stdin/stdout for Kiro integration
- **HTTP Transport**: JSON-RPC 2.0 over HTTP with streaming support for ChatGPT
- **Shared Protocol**: Both transports use identical MCP message format
- **Concurrent Operation**: Server runs both transports simultaneously

### Current State Analysis

**Existing Tool Count by Category:**
- Issues: 12 tools (many redundant search variations)
- Projects: 6 tools 
- Workflow: 7 tools
- Comments: 4 tools
- Users: 4 tools
- Time Tracking: 9 tools (excessive granularity)
- Attachments: 5 tools

**Key Problems Identified:**
1. **Search Redundancy**: Multiple issue search tools (`getMyIssues`, `getRecentIssues`, `getIssuesByProject`, etc.) that could be unified
2. **Time Tracking Bloat**: Separate tools for `logDevelopmentTime`, `logTestingTime`, `logReviewTime` when `addWorkItem` handles all cases
3. **Attachment Over-specification**: Multiple filtered attachment getters when one tool with optional filters suffices
4. **Workflow Fragmentation**: Basic state changes scattered across multiple tools
5. **CRITICAL: Invalid MCP Response Format**: Current tools return raw JSON instead of MCP-compliant response structure
6. **CRITICAL: Wrong Content Types**: Tools attempt to put JSON data in content array (violates MCP spec)
7. **Missing MCP Capabilities**: Server doesn't declare required tools capability
8. **Invalid tools/list Format**: Missing JSON-RPC 2.0 wrapper and pagination support
9. **ChatGPT Response Format**: Current tools return raw YouTrack API responses without structured content optimization
10. **Missing OpenAI Metadata**: Tool descriptors lack ChatGPT-specific metadata for enhanced integration
11. **Single Transport Limitation**: Server only supports stdio, preventing ChatGPT HTTP integration
12. **No Streaming Support**: Lack of streaming HTTP transport limits real-time response capabilities

### Target Architecture

**Consolidated Tool Set (12 tools):**

#### Core Operations (4 tools)
1. **searchIssues** - Unified search with flexible query syntax
2. **getIssue** - Single issue details
3. **createIssue** - Issue creation
4. **updateIssue** - Field updates and state changes

#### Project Management (2 tools)  
5. **listProjects** - Project listing
6. **getProject** - Project details with optional metadata (states, members, versions)

#### Workflow & Assignment (2 tools)
7. **assignIssue** - Assignment operations
8. **changeIssueState** - State transitions with optional assignment

#### Communication (2 tools)
9. **getComments** - Comment retrieval
10. **addComment** - Comment creation

#### Time & Attachments (2 tools)
11. **manageWorkItems** - Time tracking operations (add/get/update/delete)
12. **getAttachments** - Attachment listing with optional filtering

## Components and Interfaces

### Transport Layer Interfaces

#### Stdio Transport Interface
```typescript
interface StdioTransport {
  start(): Promise<void>;
  stop(): Promise<void>;
  onMessage(handler: (message: MCPMessage) => Promise<MCPResponse>): void;
  sendResponse(response: MCPResponse): Promise<void>;
}
```

#### HTTP Transport Interface
```typescript
interface HTTPTransport {
  start(port: number): Promise<void>;
  stop(): Promise<void>;
  enableCORS(): void;
  enableStreaming(): void;
  onRequest(handler: (request: MCPRequest) => Promise<MCPResponse>): void;
}
```

#### Transport Manager Interface
```typescript
interface TransportManager {
  registerTransport(name: string, transport: Transport): void;
  startAll(): Promise<void>;
  stopAll(): Promise<void>;
  getActiveTransports(): string[];
}
```

### Unified Search Interface

```typescript
interface SearchOptions {
  query?: string;           // YouTrack query syntax
  project?: string;         // Filter by project
  assignee?: string;        // Filter by assignee  
  state?: string;          // Filter by state
  recent?: number;         // Days for recent filter
  limit?: number;          // Result limit
}
```

### Enhanced Project Interface

```typescript
interface ProjectDetailsOptions {
  includeStates?: boolean;
  includeMembers?: boolean; 
  includeVersions?: boolean;
  includeStats?: boolean;
}
```

### Consolidated Work Item Interface

```typescript
interface WorkItemOperation {
  action: 'add' | 'get' | 'update' | 'delete';
  issueId: string;
  workItemId?: string;     // For update/delete
  minutes?: number;        // For add/update
  description?: string;    // For add/update
  date?: string;          // For add
}
```

## Data Models

### MCP Server Capabilities

The server must declare the `tools` capability:

```typescript
{
  "capabilities": {
    "tools": {
      "listChanged": true  // Emit notifications when tool list changes
    }
  }
}
```

### Tools List Response Format

The `tools/list` call must return this exact MCP-compliant structure:

```typescript
// MCP tools/list response format
{
  "jsonrpc": "2.0",
  "id": number,
  "result": {
    "tools": Array<{
      name: string;
      title?: string;
      description: string;
      inputSchema: JSONSchema;
      outputSchema?: JSONSchema;
      annotations?: {
        readOnlyHint?: boolean;
      };
      _meta?: {
        // OpenAI-specific fields
        "openai/toolInvocation/invoking"?: string;
        "openai/toolInvocation/invoked"?: string;
        "openai/outputTemplate"?: string;
        "openai/widgetAccessible"?: boolean;
        securitySchemes?: Array<SecurityScheme>;
      };
    }>;
    nextCursor?: string;  // Optional pagination cursor
  }
}
```

### Consolidated Tool Schema

Each consolidated tool maintains MCP compliance while optimizing for ChatGPT:

```typescript
// Example: Enhanced searchIssues with full MCP + ChatGPT compliance
{
  name: "searchIssues",
  title: "Search YouTrack Issues",
  description: "Search YouTrack issues with flexible filtering options",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "YouTrack query syntax" },
      project: { type: "string", description: "Filter by project key" },
      assignee: { type: "string", description: "Filter by assignee login" },
      state: { type: "string", description: "Filter by state name" },
      recent: { type: "integer", description: "Show issues updated in last N days" },
      limit: { type: "integer", default: 50, maximum: 200 }
    }
  },
  outputSchema: {
    type: "object",
    properties: {
      issues: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            summary: { type: "string" },
            state: { type: "string" },
            assignee: { type: "string" },
            project: { type: "string" }
          }
        }
      },
      totalCount: { type: "integer" }
    }
  },
  annotations: {
    readOnlyHint: true  // MCP annotation for read-only tools
  },
  _meta: {
    // OpenAI-specific metadata
    "openai/toolInvocation/invoking": "Searching issues...",
    "openai/toolInvocation/invoked": "Found issues",
    "openai/outputTemplate": "ui://widget/issue-list.html",
    "openai/widgetAccessible": false,
    // MCP back-compat mirror
    securitySchemes: [{ type: "noauth" }]
  }
}
```

### MCP Tool Response Format

**CRITICAL**: All tools must return responses in this exact MCP-compliant format:

```typescript
// MCP Tool Response - EXACT format required
interface MCPToolResponse {
  // MCP content array - ONLY these types allowed
  content: Array<
    | { type: "text"; text: string }
    | { type: "image"; data: string; mimeType: string }
    | { type: "audio"; data: string; mimeType: string }
    | { type: "resource_link"; uri: string; name?: string; description?: string; mimeType?: string }
    | { type: "resource"; resource: { uri: string; mimeType?: string; text?: string } }
  >;
  // Structured data for model understanding (JSON allowed here)
  structuredContent?: any;
  // MCP error flag
  isError?: boolean;
  // ChatGPT component-only metadata (hidden from model)
  _meta?: {
    [key: string]: any;
  };
}
```

### ❌ WRONG - Current Implementation:
```typescript
// This is INVALID - returning raw JSON
async ({ id }) => Issues.getIssue(id)  // Returns raw object
```

### ✅ CORRECT - MCP Compliant:
```typescript
// This is VALID - proper MCP response format
async ({ id }) => {
  const issue = await Issues.getIssue(id);
  return {
    content: [{
      type: "text",
      text: `Issue ${issue.id}: ${issue.summary} (${issue.state})`
    }],
    structuredContent: {
      issue: {
        id: issue.id,
        summary: issue.summary,
        state: issue.state,
        assignee: issue.assignee,
        project: issue.project
      }
    }
  };
}
```

### Content Type Validation Rules:

1. **`content` array**: ONLY for human-readable text, images, audio, or resource links
2. **`structuredContent`**: For JSON data that models should process
3. **`_meta`**: For component-only data hidden from the model
4. **`isError`**: Boolean flag for error responses

### Response Transformation Requirements:

All existing tools must be wrapped with response transformation:

```typescript
// Transform raw YouTrack data to MCP format
function transformToMCPResponse(data: any, summary: string): MCPToolResponse {
  return {
    content: [{
      type: "text",
      text: summary
    }],
    structuredContent: data,
    isError: false
  };
}
```

### Tool Mapping Strategy

**Consolidation Rules:**
1. **Search Tools → searchIssues**: All issue filtering becomes query parameters
2. **Time Tools → manageWorkItems**: Action-based parameter determines operation
3. **State Tools → changeIssueState**: Combines assignment and state changes
4. **Project Tools → getProject**: Optional includes replace separate tools

**Response Enhancement Rules:**
1. **Structured Content**: Extract key data points for model comprehension
2. **Human Text**: Provide readable summaries in content field
3. **Metadata Separation**: Use _meta for UI-only data
4. **Schema Validation**: Ensure responses match declared output schemas

## Error Handling

### MCP Compliance

- Follow MCP specification for protocol errors (JSON-RPC format)
- Use tool execution errors with `isError: true` for business logic failures
- Maintain consistent error response structures across all tools

### ChatGPT Error Optimization

- Provide structured error content for model understanding
- Include human-readable error messages in content field
- Use appropriate error codes and descriptions

### Validation Strategy

- Parameter validation at tool level before API calls
- Output schema validation for structured responses
- Clear error messages with actionable guidance
- Graceful fallbacks for common parameter combinations

```typescript
// MCP + ChatGPT compliant error response format
{
  content: [{
    type: "text",
    text: "Failed to search issues: Invalid project key 'INVALID'"
  }],
  structuredContent: {
    error: "INVALID_PROJECT",
    message: "Project key 'INVALID' not found",
    validProjects: ["TH", "PROJ", "DEV"]
  },
  isError: true,  // MCP required error flag
  _meta: {
    // ChatGPT-specific error metadata
    errorCode: "VALIDATION_ERROR",
    timestamp: "2025-01-01T12:00:00Z"
  }
}
```

## Testing Strategy

### Core Functionality Tests

1. **Search Consolidation**: Verify all previous search patterns work through unified interface
2. **Parameter Mapping**: Ensure legacy tool behaviors are preserved
3. **Performance**: Confirm reduced tool count improves response times
4. **Integration**: Test with both ChatGPT and Kiro usage patterns

### Migration Validation

1. **Tool Count Verification**: Confirm exactly 12 tools are exposed
2. **Functionality Coverage**: Ensure all original capabilities remain accessible
3. **Error Handling**: Test parameter validation and error responses
4. **Documentation**: Verify tool descriptions clearly indicate consolidated functionality

## Implementation Phases

### Phase 1: Transport Infrastructure
- Implement multi-transport architecture with Transport Manager
- Create Stdio Transport for Kiro compatibility
- Create HTTP Transport with streaming support for ChatGPT
- Implement shared MCP protocol layer

### Phase 2: Core Consolidation
- Implement unified `searchIssues` tool
- Consolidate time tracking into `manageWorkItems`
- Update tool registry to exclude redundant tools

### Phase 3: Enhanced Tools  
- Enhance `getProject` with optional metadata
- Implement `changeIssueState` with assignment support
- Consolidate attachment operations

### Phase 4: MCP Compliance (CRITICAL)
- Fix all tools to return proper MCP response format
- Implement response transformation layer for all existing tools
- Add MCP capabilities declaration and tools/list format
- Ensure content array only contains valid MCP types
- Move JSON data to structuredContent field

### Phase 5: ChatGPT Optimization
- Add OpenAI metadata injection for tool descriptors
- Add output schema validation for all tools
- Ensure dual compatibility (MCP standard + ChatGPT enhanced)
- Implement error handling with structured content

### Phase 6: Transport Integration & Testing
- Integrate consolidated tools with multi-transport layer
- Test stdio transport with Kiro integration patterns
- Test HTTP transport with ChatGPT streaming requirements
- Validate concurrent transport operation

### Phase 7: Cleanup & Documentation
- Remove deprecated tool files
- Update documentation and examples
- Comprehensive testing with reduced tool set
- Validate both MCP compliance and multi-transport functionality

## Benefits

### For AI Assistants
- **Reduced Decision Complexity**: 12 vs 40+ tools to choose from
- **Clearer Tool Purposes**: Each tool has distinct, non-overlapping functionality
- **Better Parameter Design**: Flexible options vs rigid separate tools
- **Enhanced ChatGPT Integration**: Structured content and metadata for optimal model understanding
- **Improved Response Processing**: Consistent format for both human and model consumption
- **Transport Flexibility**: Native support for preferred communication protocols

### For Kiro Integration
- **Native Stdio Support**: Seamless IDE integration via standard input/output
- **Fast Response Times**: Optimized stdio transport for IDE performance requirements
- **Reliable Connection**: Robust stdio connection handling and lifecycle management

### For ChatGPT Integration
- **HTTP Transport**: Web-compatible communication protocol
- **Streaming Support**: Real-time response streaming for enhanced user experience
- **CORS Compatibility**: Proper web integration with cross-origin support

### For Developers
- **Simplified Maintenance**: Single implementation per functional area
- **Consistent Patterns**: Unified parameter and response structures across transports
- **Easier Testing**: Fewer integration points to validate
- **Transport Abstraction**: Tools work identically across all transport protocols

### For Users
- **Faster Responses**: Reduced tool evaluation overhead
- **More Reliable**: Consolidated logic reduces edge cases
- **Better Documentation**: Clear tool purposes and capabilities
- **Platform Flexibility**: Works with both Kiro and ChatGPT seamlessly