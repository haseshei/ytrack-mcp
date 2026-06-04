// Manage issue comments tool

import { registerTool } from "../registry.js";
// TODO: migrate to port layer — currently calls YouTrack directly (see src/ports/)
import { VALIDATION } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";

registerTool(
  "manageComments",
  "Get, add, update, and delete comments for YouTrack issues. Use 'get' to retrieve all comments, 'add' to post a new comment, 'update' to edit an existing comment, or 'delete' to remove a comment. Comments support markdown formatting.",
  "issues",
  {
    action: {
      type: "string",
      description: "Action to perform: 'get' to retrieve all comments, 'add' to create a new comment, 'update' to edit an existing comment, 'delete' to remove a comment",
      enum: ["get", "add", "update", "delete"],
      required: true
    },
    issueId: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123')",
      required: true
    },
    commentId: {
      type: "string",
      description: "Comment ID — required for 'update' and 'delete' actions",
      required: false
    },
    text: {
      type: "string",
      description: "Comment text (markdown allowed) — required for 'add' and 'update' actions",
      minLength: 1,
      maxLength: VALIDATION.MAX_COMMENT_LENGTH,
      required: false
    }
  },
  async ({ action, issueId, commentId, text }) => {
    switch (action) {
      case "get": {
        const { getIssueComments } = await import("../../youtrack/comments.js");
        const comments = await getIssueComments(issueId);
        return { comments, returned: comments.length };
      }

      case "add": {
        if (!text) throw new MCPError("text is required for 'add' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_TEXT" });
        const { addComment } = await import("../../youtrack/comments.js");
        return addComment(issueId, text);
      }

      case "update": {
        if (!commentId) throw new MCPError("commentId is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_COMMENT_ID" });
        if (!text) throw new MCPError("text is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_TEXT" });
        const { updateComment } = await import("../../youtrack/comments.js");
        return updateComment(issueId, commentId, text);
      }

      case "delete": {
        if (!commentId) throw new MCPError("commentId is required for 'delete' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_COMMENT_ID" });
        const { deleteComment } = await import("../../youtrack/comments.js");
        await deleteComment(issueId, commentId);
        return { success: true, message: `Comment ${commentId} deleted successfully` };
      }

      default:
        throw new MCPError(`Invalid action: ${action}`, ErrorType.PARAMETER_ERROR, { code: "INVALID_ACTION", details: { validActions: ["get", "add", "update", "delete"] } });
    }
  },
  {
    title: "Manage Issue Comments",
    annotations: { readOnlyHint: false }
  }
);
