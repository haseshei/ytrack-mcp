// Change issue state and assignment tool

import { registerTool } from "../registry.js";
// TODO: migrate to port layer — currently calls YouTrack directly (see src/ports/)
import * as Workflow from "../../youtrack/workflow.js";

registerTool(
  "changeIssueState",
  "Change issue state and optionally assign it to a user. Use this for workflow transitions like moving issues to 'In Progress', 'Done', 'Blocked', or any project-specific state. Can simultaneously update assignee and add a comment explaining the change.",
  "workflow",
  {
    id: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123').",
      required: true
    },
    state: {
      type: "string",
      description: "Target state name (e.g., 'Backlog', 'In Progress', 'Done', 'Blocked'). State names are project-specific - use manageProjects with includeStates to see available states.",
      required: true
    },
    assignee: {
      type: "string",
      description: "User login to assign the issue to (e.g., 'john.doe'). Use 'unassign' to remove the current assignee. Use 'me' to assign to yourself.",
      required: false
    },
    comment: {
      type: "string",
      description: "Optional comment to add when changing state. Useful for explaining why an issue is blocked or providing context for the state change. Supports markdown formatting.",
      required: false
    }
  },
  async ({ id, state, assignee, comment }) => {
    // Change state first
    let issue = await Workflow.moveIssueToState(id, state);

    // Handle assignment
    if (assignee) {
      if (assignee === 'unassign') {
        issue = await Workflow.unassignIssue(id);
      } else {
        issue = await Workflow.assignIssue(id, assignee);
      }
    }

    // Add comment if provided
    if (comment) {
      const { addComment } = await import("../../youtrack/comments.js");
      await addComment(id, comment);
    }

    return issue;
  },
  {
    title: "Change Issue State"
  }
);
