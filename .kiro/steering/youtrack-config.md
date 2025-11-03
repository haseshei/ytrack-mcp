---
inclusion: always
---

# YouTrack Configuration

## Environment Variables

The following YouTrack configuration should be used for all MCP server operations:

```bash
export YT_BASE=https://track.sheikh.cloud
export YT_TOKEN=perm-aGFzZWVi.NDQtMA==.0wWCs4TNVUfvQRzKd8sG1dPla6KKdq
```

## YouTrack Instance Details

- **Base URL**: https://track.sheikh.cloud
- **Token Type**: Permanent token
- **Token Permissions**: Full access for issue management, project operations, time tracking, and user management

## Usage in Development

When running the MCP server locally or in development:

```bash
# Set environment variables
export YT_BASE=https://track.sheikh.cloud
export YT_TOKEN=perm-aGFzZWVi.NDQtMA==.0wWCs4TNVUfvQRzKd8sG1dPla6KKdq

# Start the server
npm start
```

## Usage in Kiro Configuration

When configuring the MCP server in Kiro, use these environment variables:

```json
{
  "mcpServers": {
    "youtrack": {
      "command": "node",
      "args": ["dist/mcp-multi-transport-server.js"],
      "env": {
        "YT_BASE": "https://track.sheikh.cloud",
        "YT_TOKEN": "perm-aGFzZWVi.NDQtMA==.0wWCs4TNVUfvQRzKd8sG1dPla6KKdq",
        "MCP_MODE": "stdio"
      },
      "disabled": false,
      "autoApprove": ["getCurrentUser", "listProjects", "searchIssues"]
    }
  }
}
```

## Testing Connection

To verify the YouTrack connection is working:

```bash
# Test API connectivity
curl -H "Authorization: Bearer perm-aGFzZWVi.NDQtMA==.0wWCs4TNVUfvQRzKd8sG1dPla6KKdq" \
     "https://track.sheikh.cloud/api/admin/projects?top=1"

# Test with the MCP server
npm test
```

## Security Notes

- This is a permanent token with full access permissions
- The token should be kept secure and not committed to version control
- The token has access to all projects and issues in the YouTrack instance
- For production deployments, consider using environment-specific tokens with limited permissions