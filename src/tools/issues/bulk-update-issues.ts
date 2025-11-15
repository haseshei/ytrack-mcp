// Bulk update issues tool

import { registerTool } from "../registry.js";
import * as Issues from "../../youtrack/issues.js";

registerTool(
  "bulkUpdateIssues",
  "Update multiple YouTrack issues at once. Supports two modes: (1) 'uniform' mode to apply the same field changes to multiple issues, or (2) 'per-issue' mode to apply different field changes to each issue. Returns detailed success/failure information for each issue, including which issues were updated successfully and which failed with error details.",
  "issues",
  {
    mode: {
      type: "string",
      description: "Update mode: 'uniform' to apply same fields to all issues, 'per-issue' for different fields per issue",
      required: true,
      enum: ["uniform", "per-issue"]
    },
    issueIds: {
      type: "array",
      description: "Array of issue IDs to update (required for 'uniform' mode). Example: ['TH-1', 'TH-2', 'TH-3']",
      required: false,
      items: { type: "string" }
    },
    fields: {
      type: "array",
      description: "Field updates to apply to all issues (required for 'uniform' mode). Each field specifies name and value. Use 'Summary' for issue TITLE, 'Description' for detailed BODY TEXT. Examples: {name: 'Description', value: 'New description'}, {name: 'State', value: 'In Progress'}",
      required: false,
      items: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Field name. Use 'Summary' for the issue TITLE/HEADLINE, 'Description' for the detailed BODY TEXT. Other fields: 'State', 'Assignee', 'Priority', 'Type', etc."
          },
          value: {
            type: "string",
            description: "New field value"
          }
        },
        required: ["name", "value"]
      }
    },
    updates: {
      type: "array",
      description: "Array of per-issue updates (required for 'per-issue' mode). Each update specifies an issueId and its specific field changes.",
      required: false,
      items: {
        type: "object",
        properties: {
          issueId: {
            type: "string",
            description: "Issue ID (e.g., 'TH-123')"
          },
          fields: {
            type: "array",
            description: "Field updates for this specific issue",
            items: {
              type: "object",
              properties: {
                name: {
                  type: "string",
                  description: "Field name"
                },
                value: {
                  type: "string",
                  description: "New field value"
                }
              }
            }
          }
        }
      }
    }
  },
  async ({ mode, issueIds, fields, updates }) => {
    // Validate mode-specific required parameters
    if (mode === 'uniform') {
      if (!issueIds || !fields) {
        throw new Error("issueIds and fields are required for uniform mode");
      }
      
      // Transform fields array to object format
      const fieldsObject: Record<string, any> = {};
      for (const field of fields) {
        fieldsObject[field.name] = field.value;
      }
      
      return Issues.bulkUpdateIssues({ issueIds, fields: fieldsObject });
    } else if (mode === 'per-issue') {
      if (!updates) {
        throw new Error("updates array is required for per-issue mode");
      }
      
      // Transform updates array format to function input format
      const normalizedUpdates = updates.map((u: any) => ({
        issueId: u.issueId,
        fields: u.fields.reduce((acc: Record<string, any>, f: any) => ({ ...acc, [f.name]: f.value }), {})
      }));
      
      return Issues.bulkUpdateIssues({ updates: normalizedUpdates });
    } else {
      throw new Error(`Invalid mode: ${mode}. Must be 'uniform' or 'per-issue'`);
    }
  },
  {
    title: "Bulk Update Issues"
  }
);
