// Manage work items (time tracking) tool

import { registerTool } from "../registry.js";
import { getRepositoryContainer } from "../../ports/container.js";
import { TIME } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";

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
  async ({ action, issueId, workItemId, minutes, description, date, workType = "Development", userLogin }) => {
    const workItems = getRepositoryContainer().workItems;

    switch (action) {
      case "add":
        if (!minutes) throw new MCPError("minutes is required for 'add' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_MINUTES" });
        return workItems.add(issueId, minutes, description, date, workType);

      case "get": {
        const items = await workItems.list(issueId);
        return { workItems: items, returned: items.length };
      }

      case "update":
        if (!workItemId) throw new MCPError("workItemId is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_WORK_ITEM_ID" });
        if (minutes === undefined) throw new MCPError("minutes is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_MINUTES" });
        return workItems.update(issueId, workItemId, minutes, description);

      case "delete":
        if (!workItemId) throw new MCPError("workItemId is required for 'delete' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_WORK_ITEM_ID" });
        await workItems.delete(issueId, workItemId);
        return { success: true, message: "Work item deleted" };

      case "total": {
        if (userLogin) {
          const totalMinutes = await workItems.timeByUser(issueId, userLogin);
          return { issueId, userLogin, totalMinutes, totalHours: Math.round(totalMinutes / TIME.MINUTES_PER_HOUR * TIME.HOUR_DECIMAL_PLACES) / TIME.HOUR_DECIMAL_PLACES };
        } else {
          const totalMinutes = await workItems.totalTime(issueId);
          return { issueId, totalMinutes, totalHours: Math.round(totalMinutes / TIME.MINUTES_PER_HOUR * TIME.HOUR_DECIMAL_PLACES) / TIME.HOUR_DECIMAL_PLACES };
        }
      }

      default:
        throw new MCPError(`Invalid action: ${action}`, ErrorType.PARAMETER_ERROR, { code: "INVALID_ACTION", details: { validActions: ["add", "get", "update", "delete", "total"] } });
    }
  },
  {
    title: "Manage Work Items"
  }
);
