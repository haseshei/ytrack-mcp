// Update issue fields tool

import { registerTool } from "../registry.js";
import { getRepositoryContainer } from "../../ports/container.js";

registerTool(
  "updateIssue",
  "Update fields of an existing YouTrack issue. Use this to modify issue properties like summary (title), description (body text), state, priority, assignee, or custom fields. Note: 'Summary' is the issue TITLE, 'Description' is the detailed BODY TEXT. For simple state changes with assignment, consider using changeIssueState instead.",
  "issues",
  {
    id: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123').",
      required: true
    },
    fields: {
      type: "array",
      description: "Array of field updates. Each field update specifies the field name and new value. Examples: {name: 'State', value: 'In Progress'}, {name: 'Priority', value: 'Critical'}, {name: 'Summary', value: 'New title'}, {name: 'Description', value: 'New detailed text'}",
      required: true,
      items: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Field name. Use 'Summary' for the issue TITLE/HEADLINE, 'Description' for the detailed BODY TEXT. Other fields: 'State', 'Assignee', 'Priority', 'Type', etc."
          },
          value: {
            type: "string",
            description: "New field value (e.g., 'In Progress', 'Critical', 'john.doe', 'New issue title')"
          }
        },
        required: ["name", "value"]
      }
    }
  },
  async ({ id, fields }) => {
    const fieldsObject: Record<string, any> = {};
    for (const field of fields) {
      fieldsObject[field.name] = field.value;
    }
    return getRepositoryContainer().issues.update(id, fieldsObject);
  },
  {
    title: "Update Issue Fields"
  }
);
