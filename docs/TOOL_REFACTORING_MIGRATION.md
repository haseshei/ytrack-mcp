# Tool Refactoring Migration Guide

## Overview

This guide helps you migrate from the old consolidated tool architecture to the new refactored structure. The main change is the split of `manageIssues` into two focused tools: `createIssue` and `createTaskHierarchy`.

## What Changed

### Tool Split: manageIssues → createIssue + createTaskHierarchy

The old `manageIssues` tool combined single issue creation with complex bulk hierarchy operations. This has been split into:

1. **createIssue** - Simple single issue creation (90% of use cases)
2. **createTaskHierarchy** - Bulk task creation with parent-child relationships

### Directory Structure

Tools are now organized by functional area:

```
src/tools/
├── index.ts                    # Main registry
├── issues/
│   ├── create-issue.ts         # NEW: Single issue creation
│   ├── create-hierarchy.ts     # NEW: Bulk hierarchy creation
│   ├── search-issues.ts        # Moved from consolidated-tools.ts
│   ├── get-issue.ts            # Moved from consolidated-tools.ts
│   ├── update-issue.ts         # Moved from consolidated-tools.ts
│   ├── manage-comments.ts      # Moved from consolidated-tools.ts
│   └── get-attachments.ts      # Moved from consolidated-tools.ts
├── projects/
│   └── manage-projects.ts      # Moved from consolidated-tools.ts
├── workflow/
│   └── change-issue-state.ts   # Moved from consolidated-tools.ts
├── time-tracking/
│   └── manage-work-items.ts    # Moved from consolidated-tools.ts
├── users/
│   └── get-current-user.ts     # Moved from consolidated-tools.ts
└── validation/
    ├── common-validation.ts    # NEW: Shared validation utilities
    └── issue-validation.ts     # NEW: Issue parameter validation

src/youtrack/
└── validation/
    └── hierarchy-validation.ts # NEW: Hierarchy validation logic
```

## Migration Examples

### Creating a Single Issue

**OLD (manageIssues with action parameter):**
```typescript
{
  "tool": "manageIssues",
  "arguments": {
    "action": "create",
    "project": "TH",
    "summary": "Implement user authentication",
    "description": "Add JWT-based authentication",
    "type": "Task",
    "priority": "Normal",
    "assignee": "john.doe"
  }
}
```

**NEW (createIssue - simpler, no action parameter):**
```typescript
{
  "tool": "createIssue",
  "arguments": {
    "project": "TH",
    "summary": "Implement user authentication",
    "description": "Add JWT-based authentication",
    "type": "Task",
    "priority": "Normal",
    "assignee": "john.doe"
  }
}
```

### Creating Task Hierarchy

**OLD (manageIssues with createHierarchy action):**
```typescript
{
  "tool": "manageIssues",
  "arguments": {
    "action": "createHierarchy",
    "project": "TH",
    "tasks": [
      {
        "summary": "User Authentication System",
        "type": "Epic",
        "description": "Complete authentication implementation"
      },
      {
        "summary": "Implement JWT token generation",
        "type": "Task",
        "parent": "User Authentication System"
      },
      {
        "summary": "Add login endpoint",
        "type": "Task",
        "parent": "User Authentication System"
      }
    ]
  }
}
```

**NEW (createTaskHierarchy - clearer purpose, better documentation):**
```typescript
{
  "tool": "createTaskHierarchy",
  "arguments": {
    "project": "TH",
    "tasks": [
      {
        "summary": "User Authentication System",
        "type": "Epic",
        "description": "Complete authentication implementation"
      },
      {
        "summary": "Implement JWT token generation",
        "type": "Task",
        "parent": "User Authentication System"
      },
      {
        "summary": "Add login endpoint",
        "type": "Task",
        "parent": "User Authentication System"
      }
    ],
    "defaultAssignee": "john.doe"
  }
}
```

## When to Use Which Tool

### Use `createIssue` when:
- Creating a single issue
- You have all the information for one issue
- You don't need parent-child relationships
- You want the simplest, fastest way to create an issue

**Examples:**
- Bug reports
- Feature requests
- Individual tasks
- Quick issue creation

### Use `createTaskHierarchy` when:
- Creating multiple related tasks at once
- You need parent-child relationships (epics with subtasks)
- Planning a project or feature with multiple tasks
- You want to establish task hierarchy in one operation

**Examples:**
- Project planning (epic with multiple tasks)
- Feature breakdown (feature with implementation tasks)
- Sprint planning (multiple related tasks)
- Complex workflows with dependencies

## Key Improvements

### 1. Accurate Tool Descriptions

**OLD Description (misleading):**
> "Manage YouTrack issues including creation, bulk operations, and structured task hierarchies with parent-child relationships."

This suggested custom field setup was needed for hierarchy.

**NEW Descriptions (accurate):**

**createIssue:**
> "Create a single YouTrack issue. Use this for creating individual issues with basic fields. For bulk task creation with parent-child relationships, use createTaskHierarchy instead."

**createTaskHierarchy:**
> "Create multiple tasks with parent-child relationships using YouTrack's native hierarchy system.
>
> HIERARCHY: YouTrack has built-in parent-child relationships via subtask links. This tool uses YouTrack's commands API to create these relationships automatically. No custom field setup is needed.
>
> PARENT REFERENCES: Use either the task summary or zero-based index (0, 1, 2, etc.) to reference parent tasks within the same hierarchy."

### 2. Clearer Parameters

**createIssue** has straightforward required/optional parameters:
- Required: `project`, `summary`
- Optional: `description`, `type`, `priority`, `assignee`, `state`, `tags`

**createTaskHierarchy** has clear structure:
- Required: `project`, `tasks` array
- Optional: `defaultAssignee`
- Each task has: `summary` (required), `type` (required), `parent` (optional), etc.

### 3. Better Error Messages

**OLD:**
```
Error: Invalid parent reference
```

**NEW:**
```
Invalid parent reference 'NonexistentTask' in task 'Child Task' (index 2)

Suggestions:
- Use the exact summary of another task as parent reference
- Use the zero-based index (0, 1, 2, etc.) of another task
- Ensure the parent task is defined in the tasks array

Available references: ["Parent Task", "0", "1"]
```

## Developer Guide

### Adding New Tools

Follow these steps to add a new tool to the MCP server:

#### 1. Choose the Right Directory

Place your tool in the appropriate functional directory:
- `src/tools/issues/` - Issue-related operations
- `src/tools/projects/` - Project management
- `src/tools/workflow/` - Workflow and state changes
- `src/tools/time-tracking/` - Time tracking operations
- `src/tools/users/` - User-related operations

#### 2. Follow Naming Conventions

**File names:** Use kebab-case with verb-noun pattern
- Single action: `create-issue.ts`, `search-issues.ts`, `get-issue.ts`
- Multi-action: `manage-projects.ts`, `manage-work-items.ts`

**Tool names:** Use camelCase matching the file name
- `createIssue`, `searchIssues`, `getIssue`
- `manageProjects`, `manageWorkItems`

#### 3. Use the Tool Template

```typescript
// src/tools/issues/your-new-tool.ts
import { registerTool } from "../registry.js";
import { yourImplementation } from "../../youtrack/your-module.js";
import { validateYourParams } from "../validation/your-validation.js";

registerTool(
  "yourToolName",
  "Clear, concise description of what this tool does and when to use it.",
  "issues", // Category: issues, projects, workflow, time-tracking, users
  {
    type: "object",
    properties: {
      // Define your parameters here
      requiredParam: {
        type: "string",
        description: "Description of required parameter"
      },
      optionalParam: {
        type: "string",
        description: "Description of optional parameter"
      }
    },
    required: ["requiredParam"]
  },
  async (params) => {
    // 1. Validate parameters
    validateYourParams(params);
    
    // 2. Call implementation
    const result = await yourImplementation(params);
    
    // 3. Return formatted response
    return {
      content: [{
        type: "text",
        text: `Operation completed successfully`
      }],
      structuredContent: result
    };
  },
  {
    // Optional metadata
    title: "Your Tool Title",
    annotations: {
      audience: ["user"],
      requiresAuth: true
    }
  }
);
```

#### 4. Create Validation Module (if needed)

If your tool has complex validation, create a validation module:

```typescript
// src/tools/validation/your-validation.ts
import { MCPError, ErrorType } from "../../error-handling.js";

export function validateYourParams(params: YourParamsType): void {
  if (!params.requiredParam) {
    throw new MCPError(
      "requiredParam is required",
      ErrorType.VALIDATION_ERROR,
      {
        code: "MISSING_REQUIRED_PARAM",
        details: { param: "requiredParam" },
        suggestions: [
          "Provide the requiredParam parameter",
          "Check the tool documentation for parameter requirements"
        ]
      }
    );
  }
  
  // Additional validation...
}
```

#### 5. Register in Index

Add your tool import to `src/tools/index.ts`:

```typescript
// src/tools/index.ts
import "./issues/your-new-tool.js";
// ... other imports

export { toolRegistry } from "./registry.js";
```

#### 6. Write Tests

Create integration tests for your tool:

```typescript
// tests/integration/your-tool.test.ts
import { describe, it, expect } from "vitest";
import { toolRegistry } from "../../src/tools/index.js";

describe("yourToolName", () => {
  it("should be registered", () => {
    const tool = toolRegistry.get("yourToolName");
    expect(tool).toBeDefined();
  });
  
  it("should validate required parameters", async () => {
    const tool = toolRegistry.get("yourToolName");
    await expect(
      tool.handler({})
    ).rejects.toThrow("requiredParam is required");
  });
  
  // Add more tests...
});
```

### Validation Module Usage

#### Common Validation Utilities

Use shared validation functions from `src/tools/validation/common-validation.ts`:

```typescript
import {
  validateRequired,
  validateStringLength,
  validatePattern,
  validateEnum,
  ValidationError
} from "../validation/common-validation.js";

// Validate required field
validateRequired(params.project, "project");

// Validate string length
validateStringLength(params.summary, "summary", 3, 255);

// Validate pattern (regex)
validatePattern(
  params.projectKey,
  "projectKey",
  /^[A-Z][A-Z0-9]*$/,
  "Project key must start with uppercase letter"
);

// Validate enum value
validateEnum(
  params.priority,
  "priority",
  ["Critical", "Major", "Normal", "Minor"],
  "Priority"
);
```

#### Issue-Specific Validation

Use issue validation functions from `src/tools/validation/issue-validation.ts`:

```typescript
import {
  validateIssueCreation,
  validateProjectKey,
  validateIssueSummary
} from "../validation/issue-validation.js";

// Validate complete issue creation parameters
validateIssueCreation(params);

// Validate individual fields
validateProjectKey(params.project);
validateIssueSummary(params.summary);
```

#### Hierarchy Validation

Use hierarchy validation from `src/youtrack/validation/hierarchy-validation.ts`:

```typescript
import {
  validateTaskHierarchy,
  validateParentReferences,
  validateTaskTypes
} from "../../youtrack/validation/hierarchy-validation.js";

// Validate complete hierarchy
const validationResult = validateTaskHierarchy(
  params.tasks,
  projectCapabilities
);

if (!validationResult.isValid) {
  throw new MCPError(
    "Task hierarchy validation failed",
    ErrorType.VALIDATION_ERROR,
    {
      code: "INVALID_HIERARCHY",
      details: {
        errors: validationResult.errors,
        warnings: validationResult.warnings
      }
    }
  );
}
```

### Naming Conventions

#### Tool Names

**Single-action tools** (verb + noun):
- `createIssue` - Creates a single issue
- `getIssue` - Retrieves a single issue
- `updateIssue` - Updates an issue
- `searchIssues` - Searches for issues
- `deleteIssue` - Deletes an issue

**Multi-action tools** (manage + noun):
- `manageProjects` - Multiple project operations (list, create, update)
- `manageWorkItems` - Multiple work item operations (add, update, delete)
- `manageComments` - Multiple comment operations (add, update, delete)

**Use manage-noun only when:**
- Operations share significant implementation logic
- Operations are tightly related (CRUD on same entity)
- Splitting would create excessive duplication

#### File Names

Use kebab-case matching the tool name:
- `create-issue.ts` → `createIssue`
- `search-issues.ts` → `searchIssues`
- `manage-projects.ts` → `manageProjects`

#### Directory Names

Use kebab-case for directory names:
- `src/tools/issues/`
- `src/tools/time-tracking/`
- `src/youtrack/validation/`

#### Variable and Function Names

Use camelCase for variables and functions:
- `validateIssueCreation()`
- `createTaskHierarchy()`
- `projectCapabilities`

### Code Organization Principles

#### 1. Separation of Concerns

**Tool Definition** (in `src/tools/`):
- Tool schema and registration
- Parameter validation calls
- Response formatting
- Thin wrapper around implementation

**Implementation** (in `src/youtrack/`):
- Business logic
- API calls
- Data transformation
- Error handling

**Validation** (in `src/tools/validation/` or `src/youtrack/validation/`):
- Parameter validation
- Business rule validation
- Validation error messages

#### 2. File Size Limits

- Keep tool files under 300 lines
- Split at 250 lines if possible
- Extract complex logic to separate modules
- Use validation modules for complex validation

#### 3. Single Responsibility

Each file should have one clear purpose:
- Tool definition file: Register and configure one tool
- Validation file: Validate one type of operation
- Implementation file: Implement one functional area

#### 4. Clear Dependencies

```
Tool File
  ↓ imports
Validation Module
  ↓ imports
Implementation Module
  ↓ imports
API Client
```

Never import in reverse (implementation shouldn't import tool definitions).

## Testing Your Changes

### Run All Tests

```bash
npm test
```

### Run Specific Test Suite

```bash
npm test -- tests/integration/refactored-tools.test.ts
```

### Test Tool Registration

```bash
npm run build
node -e "import('./dist/tools/index.js').then(m => console.log(Array.from(m.toolRegistry.keys())))"
```

### Test with MCP Inspector

```bash
# Start the server
npm run build
node dist/mcp-multi-transport-server.js

# In another terminal, use MCP Inspector
npx @modelcontextprotocol/inspector node dist/mcp-multi-transport-server.js
```

## Troubleshooting

### Tool Not Found

**Problem:** AI assistant says tool doesn't exist

**Solution:**
1. Check tool is imported in `src/tools/index.ts`
2. Verify tool registration in tool file
3. Rebuild: `npm run build`
4. Restart MCP server

### Validation Errors

**Problem:** Getting validation errors for valid input

**Solution:**
1. Check validation logic in validation module
2. Verify parameter types match schema
3. Check required vs optional parameters
4. Review error message for specific issue

### Import Errors

**Problem:** Module not found errors

**Solution:**
1. Use `.js` extension in imports (TypeScript requirement)
2. Use relative paths correctly (`../`, `../../`)
3. Check file exists at import path
4. Rebuild: `npm run build`

## Additional Resources

- [MCP Specification](https://modelcontextprotocol.io/docs)
- [YouTrack REST API Documentation](https://www.jetbrains.com/help/youtrack/devportal/api-overview.html)
- [Project README](../README.md)
- [Multi-Transport Setup](./MULTI_TRANSPORT_SETUP.md)

## Questions or Issues?

If you encounter issues with the migration:

1. Check this guide for examples
2. Review the test files for usage patterns
3. Check tool descriptions in the code
4. Open an issue on the project repository
