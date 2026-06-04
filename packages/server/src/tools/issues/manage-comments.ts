/**
 * manageComments — consolidated comments tool.
 *
 * Actions: get · add · update · delete
 *
 * Each action is implemented as a class in ./comment-actions/. This file owns
 * only the MCP parameter schema and the single-line dispatch table.
 */

import { registerTool } from "../registry.js";
import { VALIDATION } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { GetCommentsAction } from "./comment-actions/get-comments-action.js";
import { AddCommentAction } from "./comment-actions/add-comment-action.js";
import { UpdateCommentAction } from "./comment-actions/update-comment-action.js";
import { DeleteCommentAction } from "./comment-actions/delete-comment-action.js";

// ── Dispatch table ─────────────────────────────────────────────────────────

const ACTION_HANDLERS = {
  get:    new GetCommentsAction(),
  add:    new AddCommentAction(),
  update: new UpdateCommentAction(),
  delete: new DeleteCommentAction(),
} as const;

type CommentAction = keyof typeof ACTION_HANDLERS;

// ── Tool registration ──────────────────────────────────────────────────────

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
  async (rawArgs) => {
    const args = rawArgs as { action: CommentAction } & Record<string, unknown>;
    const handler = ACTION_HANDLERS[args.action];

    if (!handler) {
      const validActions = Object.keys(ACTION_HANDLERS);
      throw new MCPError(`Invalid action: ${args.action}. Must be one of: ${validActions.join(", ")}`, ErrorType.PARAMETER_ERROR, {
        code: "INVALID_ACTION",
        details: { validActions },
      });
    }

    return handler.execute(args as any);
  },
  {
    title: "Manage Issue Comments",
    annotations: { readOnlyHint: false }
  }
);
