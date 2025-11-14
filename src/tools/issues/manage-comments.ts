// Manage issue comments tool

import { registerTool } from "../registry.js";

registerTool(
  "manageComments",
  "Get and add comments for YouTrack issues. Use 'get' action to retrieve all comments on an issue, or 'add' action to post a new comment. Comments support markdown formatting.",
  "issues",
  {
    action: {
      type: "string",
      description: "Action to perform: 'get' to retrieve comments, 'add' to create a new comment",
      enum: ["get", "add"],
      required: true
    },
    issueId: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123')",
      required: true
    },
    text: {
      type: "string",
      description: "Comment text (markdown allowed) - required for 'add' action",
      minLength: 1,
      maxLength: 5000,
      required: false
    }
  },
  async ({ action, issueId, text }) => {
    switch (action) {
      case "get":
        const { getIssueComments } = await import("../../youtrack/comments.js");
        return getIssueComments(issueId);

      case "add":
        if (!text) {
          throw new Error("text is required for 'add' action");
        }
        const { addComment } = await import("../../youtrack/comments.js");
        return addComment(issueId, text);

      default:
        throw new Error(`Invalid action: ${action}. Must be one of: get, add`);
    }
  },
  {
    title: "Manage Issue Comments"
  }
);
