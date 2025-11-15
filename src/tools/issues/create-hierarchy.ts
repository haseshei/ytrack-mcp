/**
 * Create task hierarchy with parent-child relationships tool
 */

import { registerTool } from "../registry.js";
import { createTaskHierarchy as createTaskHierarchyImpl } from "../../youtrack/bulk-operations.js";
import {
  validateTaskHierarchy,
  throwIfInvalid,
} from "../../youtrack/validation/hierarchy-validation.js";
import { VALIDATION } from "../../config/index.js";

registerTool(
  "createTaskHierarchy",
  `Create multiple tasks with parent-child relationships using YouTrack's native hierarchy system.

HIERARCHY: YouTrack has built-in parent-child relationships via subtask links. This tool uses YouTrack's commands API to create these relationships automatically. No custom field setup is needed for hierarchy - it's a native YouTrack feature.

PARENT REFERENCES: Use either the task summary or zero-based index (0, 1, 2, etc.) to reference parent tasks within the same hierarchy. For example, if you want task 3 to be a child of task 1, set parent to "1" or use the exact summary of task 1.

DEPENDENCIES: If your project has dependency custom fields configured, this tool will attempt to create dependency links. Unlike hierarchy (which is native), dependencies require project-specific custom field configuration. The tool will report if dependency fields are not available.

RESULTS: Returns detailed information about created tasks, successful/failed hierarchy links, and any configuration issues encountered. The response includes readable issue IDs, URLs, and summary statistics.`,
  "issues",
  {
    project: {
      type: "string",
      description: "Project key (e.g., 'TH', 'PROJ')",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: true,
    },
    tasks: {
      type: "array",
      description:
        "Array of tasks to create with hierarchy relationships. Example: [{summary: 'Parent Epic', type: 'Epic'}, {summary: 'Child Task 1', type: 'Task', parent: '0'}, {summary: 'Child Task 2', type: 'Task', parent: 'Parent Epic'}]",
      required: true,
      items: {
        type: "object",
        properties: {
          summary: {
            type: "string",
            description: "The task TITLE/HEADLINE - this is what appears in task lists (e.g., 'Implement authentication', 'Setup database'). Note: In YouTrack's API, the title field is called 'summary'.",
            minLength: VALIDATION.MIN_SUMMARY_LENGTH,
            maxLength: VALIDATION.MAX_SUMMARY_LENGTH,
          },
          description: {
            type: "string",
            description: "The detailed BODY TEXT of the task - full explanation, requirements, acceptance criteria, implementation notes, etc. This is optional and separate from the title/summary.",
            maxLength: VALIDATION.MAX_DESCRIPTION_LENGTH,
          },
          type: {
            type: "string",
            description:
              "Issue type - must match project configuration (e.g., 'Task', 'Bug', 'Epic', 'User Story'). Common types include Task, Bug, Epic, and User Story.",
          },
          priority: {
            type: "string",
            description: "Task priority level",
            enum: ["Show-stopper", "Critical", "Major", "Normal"],
          },
          estimate: {
            type: "integer",
            description: "Time estimate in hours (e.g., 2, 8, 16)",
            minimum: 0,
          },
          parent: {
            type: "string",
            description:
              "Parent task reference - use exact task summary (e.g., 'Parent Epic') or zero-based index (e.g., '0' for first task, '1' for second task). Leave empty for top-level tasks.",
          },
          dependencies: {
            type: "array",
            description:
              "Array of dependent task references using summary or index (requires project-specific custom fields). Example: ['0', 'Setup database']",
            items: { type: "string" },
          },
          assignee: {
            type: "string",
            description: "Assignee login name for this specific task (e.g., 'john.doe'). Overrides defaultAssignee if provided.",
          },
          tags: {
            type: "array",
            description: "Task tags (e.g., ['backend', 'api'], ['frontend', 'ui'])",
            items: { type: "string" },
          },
        },
        required: ["summary", "type"],
      },
    },
    defaultAssignee: {
      type: "string",
      description:
        "Default assignee login for all tasks (can be overridden per task)",
      required: false,
    },
  },
  async ({ project, tasks, defaultAssignee }) => {
    // Note: Validation is performed inside createTaskHierarchyImpl
    // which calls validateTaskHierarchy from bulk-operations.ts
    // We don't need to duplicate validation here
    
    return createTaskHierarchyImpl(project, tasks, defaultAssignee);
  },
  {
    title: "Create Task Hierarchy",
    annotations: { readOnlyHint: false },
  }
);
