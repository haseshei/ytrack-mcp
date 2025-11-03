# MCP Compliance and Type Enforcement Guide

## Overview

This document outlines the strict type enforcement and MCP compliance requirements implemented in the YouTrack MCP server to prevent type validation errors and ensure proper integration with MCP clients.

## Common Type Validation Errors

### Error: "Expected object, received array" for structuredContent

This error occurs when `structuredContent` is incorrectly set to an array instead of an object. The MCP specification requires `structuredContent` to be an object.

**❌ Incorrect:**
```typescript
{
  content: [{ type: "text", text: "Found 3 issues" }],
  structuredContent: [issue1, issue2, issue3], // WRONG: Array
  isError: false
}
```

**✅ Correct:**
```typescript
{
  content: [{ type: "text", text: "Found 3 issues" }],
  structuredContent: {
    issues: [issue1, issue2, issue3], // Wrapped in object
    count: 3,
    type: 'array'
  },
  isError: false
}
```

## MCP Response Format Requirements

### Required Structure

All tool responses MUST follow this exact structure:

```typescript
interface MCPToolResponse {
  // MCP content array - ONLY valid MCP types allowed
  content: Array<
    | { type: "text"; text: string }
    | { type: "image"; data: string; mimeType: string }
    | { type: "audio"; data: string; mimeType: string }
    | { type: "resource_link"; uri: string; name?: string; description?: string; mimeType?: string }
    | { type: "resource"; resource: { uri: string; mimeType?: string; text?: string } }
  >;
  
  // Structured data for model understanding (MUST be object or null)
  structuredContent?: object | null;
  
  // MCP error flag
  isError?: boolean;
  
  // Component-only metadata (hidden from model)
  _meta?: object;
}
```

### Type Enforcement Rules

1. **content**: Must be an array of valid MCP content types only
2. **structuredContent**: Must be an object or null, NEVER an array
3. **isError**: Must be a boolean if present
4. **_meta**: Must be an object if present, NEVER an array

## Automatic Type Correction

The server automatically corrects common type issues:

### Array to Object Wrapping

When a tool returns an array, it's automatically wrapped:

```typescript
// Input: [item1, item2, item3]
// Output structuredContent:
{
  items: [item1, item2, item3],
  count: 3,
  type: 'array'
}
```

### Primitive Value Wrapping

When a tool returns a primitive value:

```typescript
// Input: "some string"
// Output structuredContent:
{
  value: "some string",
  type: "string"
}
```

## Validation Process

### 1. Parameter Validation
- Required parameters presence check
- Type validation (string, number, boolean, array)
- Constraint validation (min/max, length, pattern)
- YouTrack-specific format validation (issue IDs, project keys, dates)

### 2. Output Validation
- Schema compliance check against defined output schemas
- Type validation for returned data structures
- Required field presence validation

### 3. MCP Response Transformation
- Automatic wrapping of raw data into MCP format
- Content array generation with human-readable summaries
- Structured content preparation for model consumption
- Metadata attachment for component use

### 4. Strict MCP Validation
- Content array type validation (only valid MCP types)
- StructuredContent object enforcement (never arrays)
- Error flag validation
- Metadata structure validation

## Error Handling

### Validation Errors

When validation fails, structured error responses are returned:

```typescript
{
  content: [{
    type: "text",
    text: "Error in toolName: validation message"
  }],
  structuredContent: {
    error: "VALIDATION_ERROR",
    code: "MCP_RESPONSE_INVALID",
    message: "detailed error message",
    details: { /* validation details */ },
    suggestions: ["suggestion 1", "suggestion 2"]
  },
  isError: true,
  _meta: {
    errorType: "VALIDATION_ERROR",
    toolName: "toolName",
    timestamp: "2025-01-01T12:00:00Z"
  }
}
```

### Common Validation Errors

1. **MISSING_REQUIRED_PARAMS**: Required parameters not provided
2. **INVALID_PARAMETER_TYPE**: Parameter type mismatch
3. **PARAMETER_OUT_OF_RANGE**: Numeric parameter outside allowed range
4. **PARAMETER_TOO_LONG/TOO_SHORT**: String length validation failure
5. **PARAMETER_PATTERN_MISMATCH**: String pattern validation failure
6. **INVALID_ENUM_VALUE**: Parameter not in allowed enum values
7. **OUTPUT_SCHEMA_MISMATCH**: Tool output doesn't match expected schema
8. **MCP_RESPONSE_INVALID**: Response structure validation failure

## Tool Implementation Guidelines

### Correct Tool Handler Pattern

```typescript
registerTool(
  "toolName",
  "Tool description",
  "category",
  {
    // Parameter definitions with validation
    param1: {
      type: "string",
      required: true,
      minLength: 1,
      maxLength: 100
    }
  },
  async ({ param1 }) => {
    // Tool logic here
    const result = await someApiCall(param1);
    
    // Return raw data - transformation happens automatically
    return result;
  },
  {
    title: "Tool Title",
    annotations: { readOnlyHint: true }
  }
);
```

### What NOT to Do

❌ **Don't return MCP format directly:**
```typescript
// WRONG - bypasses validation
return {
  content: [{ type: "text", text: "result" }],
  structuredContent: result
};
```

❌ **Don't return arrays for structuredContent:**
```typescript
// WRONG - will cause validation error
return [item1, item2, item3];
```

✅ **Do return raw data:**
```typescript
// CORRECT - let transformation handle MCP format
return result;
```

## Testing MCP Compliance

### Manual Testing

Use the integration tests to verify MCP compliance:

```bash
npm test
```

### Integration Tests

Run the MCP compliance test suite:

```bash
npm test -- tests/integration/mcp-compliance.test.ts
```

### Response Format Tests

Verify response format compliance:

```bash
npm test -- tests/integration/response-format.test.ts
```

## Debugging Type Issues

### Enable Debug Logging

Set environment variable for detailed logging:

```bash
DEBUG=mcp:* npm start
```

### Check Response Structure

Use the validation utility to check responses:

```typescript
import { MCPResponseTransformer } from './src/mcp-response.js';

const validation = MCPResponseTransformer.validateMCPResponse(response);
if (!validation.valid) {
  console.log('Validation errors:', validation.errors);
}
```

### Common Debugging Steps

1. **Check tool registration**: Ensure tools use `registerTool()` function
2. **Verify response transformation**: Confirm `wrapHandlerWithMCPResponse` is applied
3. **Validate output schemas**: Check OUTPUT_SCHEMAS definitions
4. **Test individual tools**: Use test script to isolate issues
5. **Check error logs**: Look for validation error details

## Best Practices

### 1. Always Use Type-Safe Parameters

```typescript
// Define strict parameter types
{
  id: {
    type: "string",
    required: true,
    pattern: "^[A-Z]+-\\d+$" // Issue ID format
  },
  limit: {
    type: "integer",
    minimum: 1,
    maximum: 200,
    default: 50
  }
}
```

### 2. Implement Proper Error Handling

```typescript
async ({ id }) => {
  try {
    return await apiCall(id);
  } catch (error) {
    // Let error handler transform to MCP format
    throw error;
  }
}
```

### 3. Use Output Schemas

Define expected output structure:

```typescript
const OUTPUT_SCHEMAS = {
  toolName: {
    type: "object",
    properties: {
      items: { type: "array" },
      count: { type: "integer" }
    }
  }
};
```

### 4. Test Edge Cases

- Empty results
- Large datasets
- Error conditions
- Invalid parameters
- Network failures

## Migration from Non-Compliant Code

### Step 1: Identify Direct Returns

Find tools returning raw arrays or non-MCP format:

```bash
grep -r "return \[" src/tools/
grep -r "structuredContent.*\[" src/
```

### Step 2: Update Tool Handlers

Replace direct MCP returns with raw data returns:

```typescript
// Before
async () => {
  const data = await apiCall();
  return {
    content: [{ type: "text", text: "summary" }],
    structuredContent: data
  };
}

// After
async () => {
  return await apiCall(); // Let transformation handle MCP format
}
```

### Step 3: Add Validation

Ensure all tools go through the registry transformation:

```typescript
// Use registerTool() function
registerTool(name, description, category, params, handler, options);
```

### Step 4: Test Compliance

Run tests to verify MCP compliance:

```bash
npm test
```

## Troubleshooting

### Issue: "structuredContent is an array"

**Cause**: Tool returning array directly or bypassing transformation

**Solution**: 
1. Check tool uses `registerTool()`
2. Verify handler returns raw data
3. Ensure no direct MCP format returns

### Issue: "Invalid content array"

**Cause**: Content array contains non-MCP types

**Solution**:
1. Check content generation in transformation
2. Verify only valid MCP types used
3. Update content type definitions

### Issue: "Output schema mismatch"

**Cause**: Tool output doesn't match defined schema

**Solution**:
1. Update output schema definition
2. Fix tool implementation
3. Add proper data transformation

### Issue: "Tool not found"

**Cause**: Tool not properly registered

**Solution**:
1. Check tool registration in consolidated-tools.ts
2. Verify import in tools/index.ts
3. Ensure no naming conflicts

## Performance Considerations

### Validation Overhead

- Validation adds ~1-2ms per tool call
- Caching of schemas reduces repeated validation
- Async validation doesn't block response

### Memory Usage

- Response transformation creates new objects
- Validation keeps minimal state
- Error objects include full context for debugging

### Optimization Tips

1. **Use output schemas**: Enables faster validation
2. **Minimize error details**: In production, reduce error verbosity
3. **Cache validation results**: For repeated identical responses
4. **Batch operations**: Combine multiple API calls when possible

## Conclusion

Strict type enforcement ensures reliable MCP compliance and prevents integration issues. The automatic transformation and validation system handles most cases transparently while providing detailed error information for debugging.

For additional support, check the integration tests and example implementations in the codebase.