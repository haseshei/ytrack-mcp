/**
 * Create single YouTrack issue tool
 */

import { registerTool } from "../registry.js";
import { getRepositoryContainer } from "../../ports/container.js";
import {
  validateIssueCreation,
  CreateIssueParams,
} from "../validation/issue-validation.js";
import { VALIDATION } from "../../config/index.js";

registerTool(
  "createIssue",
  "Create a single YouTrack issue. The 'summary' parameter is the issue TITLE (the short headline), and 'description' is the detailed body text. Use this for creating individual issues with basic fields. For bulk task creation with parent-child relationships, use createIssuesWithHierarchy instead. YouTrack will automatically handle issue numbering and default field values based on project configuration.",
  "issues",
  {
    project: {
      type: "string",
      description: "Project key - uppercase letters and numbers only (e.g., 'TH', 'PROJ', 'DEV123')",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: true,
    },
    summary: {
      type: "string",
      description: "The issue TITLE/HEADLINE - this is what appears in issue lists (e.g., 'Fix login bug', 'Implement user authentication'). Note: In YouTrack's API, the title field is called 'summary'.",
      minLength: VALIDATION.MIN_SUMMARY_LENGTH,
      maxLength: VALIDATION.MAX_SUMMARY_LENGTH,
      required: true,
    },
    description: {
      type: "string",
      description: "The detailed BODY TEXT of the issue - full explanation, steps to reproduce, acceptance criteria, etc. This is optional and separate from the title/summary.",
      maxLength: VALIDATION.MAX_DESCRIPTION_LENGTH,
      required: false,
    },
    type: {
      type: "string",
      description:
        "Issue type (e.g., 'Task', 'Bug', 'Epic', 'User Story'). Common types include Task, Bug, Epic, and User Story. If not specified or unavailable, project default will be used.",
      required: false,
    },
    priority: {
      type: "string",
      description: "Issue priority level",
      enum: ["Show-stopper", "Critical", "Major", "Normal"],
      required: false,
    },
    assignee: {
      type: "string",
      description: "Assignee login name (e.g., 'john.doe', 'jane.smith'). Use getCurrentUser to find your own login.",
      required: false,
    },
    state: {
      type: "string",
      description:
        "Initial state (e.g., 'Backlog', 'Open', 'To Do', 'In Progress'). If not specified, project default will be used. State names are project-specific.",
      required: false,
    },
    tags: {
      type: "array",
      description: "Array of tag names to apply to the issue (e.g., ['frontend', 'urgent'], ['bug', 'security'])",
      items: { type: "string" },
      required: false,
    },
  },
  async ({ project, summary, description, type, priority, assignee, state, tags }) => {
    // Validate parameters
    const params: CreateIssueParams = {
      project,
      summary,
      description,
      type,
      priority,
      assignee,
      state,
      tags,
    };
    validateIssueCreation(params);

    // Build custom fields object
    const fields: Record<string, any> = {};

    if (type) {
      fields.Type = { name: type, $type: "EnumBundleElement" };
    }
    if (priority) {
      fields.Priority = { name: priority, $type: "EnumBundleElement" };
    }
    if (assignee) {
      fields.Assignee = { login: assignee, $type: "User" };
    }
    if (state) {
      fields.State = { name: state, $type: "StateBundleElement" };
    }
    if (tags && tags.length > 0) {
      fields.Tags = tags.map((tag: string) => ({ name: tag }));
    }

    // description is passed inside fields; the adapter extracts it to the root level
    return getRepositoryContainer().issues.create(project, summary, { description, ...fields });
  },
  {
    title: "Create Issue",
    annotations: { readOnlyHint: false },
  }
);
