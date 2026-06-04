/**
 * manageWorkItems — consolidated time-tracking tool.
 *
 * Actions: add · get · update · delete · total
 *
 * Each action is implemented as a class in ./actions/. This file owns only
 * the MCP parameter schema and the single-line dispatch table.
 */

import { registerTool } from "../registry.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { AddWorkItemAction } from "./actions/add-work-item-action.js";
import { GetWorkItemsAction } from "./actions/get-work-items-action.js";
import { UpdateWorkItemAction } from "./actions/update-work-item-action.js";
import { DeleteWorkItemAction } from "./actions/delete-work-item-action.js";
import { TotalWorkItemsAction } from "./actions/total-work-items-action.js";

// ── Dispatch table ─────────────────────────────────────────────────────────

const ACTION_HANDLERS = {
  add:    new AddWorkItemAction(),
  get:    new GetWorkItemsAction(),
  update: new UpdateWorkItemAction(),
  delete: new DeleteWorkItemAction(),
  total:  new TotalWorkItemsAction(),
} as const;

type WorkItemAction = keyof typeof ACTION_HANDLERS;

// ── Tool registration ──────────────────────────────────────────────────────

registerTool(
  "manageWorkItems",
  "Manage work items (time tracking entries) for YouTrack issues. Use 'add' to log time spent, 'get' to retrieve all time entries, 'update' to modify existing entries, 'delete' to remove entries, or 'total' to calculate total time spent. Supports different work types like Development, Testing, and Code Review.",
  "time-tracking",
  {
    action: {
      type: "string",
      description: "Action to perform: 'add' (log new time entry), 'get' (retrieve all entries), 'update' (modify existing entry), 'delete' (remove entry), 'total' (calculate total time spent)",
      enum: ["add", "get", "update", "delete", "total"],
      required: true
    },
    issueId: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123').",
      required: true
    },
    workItemId: {
      type: "string",
      description: "Work item ID (required for update/delete actions)",
      required: false
    },
    minutes: {
      type: "integer",
      description: "Duration in minutes (required for add/update actions). Example: 30 for half hour, 120 for 2 hours, 480 for full day",
      minimum: 1,
      required: false
    },
    description: {
      type: "string",
      description: "Work description explaining what was done (optional for add/update actions). Example: 'Implemented user authentication', 'Fixed login bug', 'Code review for PR #123'",
      required: false
    },
    date: {
      type: "string",
      format: "date",
      description: "Date when work was performed in YYYY-MM-DD format (optional for add action, defaults to today). Example: '2024-11-14'",
      required: false
    },
    workType: {
      type: "string",
      description: "Type of work performed: 'Development' (coding/implementation), 'Testing' (QA/testing), 'Code Review' (reviewing others' code). Defaults to 'Development' if not specified.",
      enum: ["Development", "Testing", "Code Review"],
      required: false
    },
    userLogin: {
      type: "string",
      description: "User login for filtering time spent (used with total action)",
      required: false
    }
  },
  async (rawArgs) => {
    const args = rawArgs as { action: WorkItemAction } & Record<string, unknown>;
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
    title: "Manage Work Items"
  }
);
