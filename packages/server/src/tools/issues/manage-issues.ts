/**
 * manageIssues — consolidated single-issue tool.
 *
 * Actions: create · get · update · search · link · getAttachments
 *
 * Each action is implemented as a class in ./actions/. This file owns only
 * the MCP parameter schema and the single-line dispatch table.
 */

import { registerTool } from "../registry.js";
import { VALIDATION, LIMITS } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { CreateIssueAction } from "./actions/create-issue-action.js";
import { GetIssueAction } from "./actions/get-issue-action.js";
import { UpdateIssueAction } from "./actions/update-issue-action.js";
import { SearchIssuesAction } from "./actions/search-issues-action.js";
import { LinkIssuesAction } from "./actions/link-issues-action.js";
import { GetAttachmentsAction } from "./actions/get-attachments-action.js";
import { DeleteIssueAction } from "./actions/delete-issue-action.js";
import { GetHistoryAction } from "./actions/get-history-action.js";
import { ApplyCommandAction } from "./actions/apply-command-action.js";

// ── Dispatch table ─────────────────────────────────────────────────────────
// Adding a new action: create a class in ./actions/, add one line here.

const ACTION_HANDLERS = {
  create:         new CreateIssueAction(),
  get:            new GetIssueAction(),
  update:         new UpdateIssueAction(),
  search:         new SearchIssuesAction(),
  link:           new LinkIssuesAction(),
  getAttachments: new GetAttachmentsAction(),
  delete:         new DeleteIssueAction(),
  getHistory:     new GetHistoryAction(),
  command:        new ApplyCommandAction(),
} as const;

type IssueAction = keyof typeof ACTION_HANDLERS;

// ── Tool registration ──────────────────────────────────────────────────────

registerTool(
  "manageIssues",
  "Manage YouTrack issues with a single tool. " +
    "Actions:\n" +
    "  'create'  — create a single issue in a project (use 'bulkIssues' for multiple issues at once)\n" +
    "  'get'     — fetch full details for a known issue ID; use 'search' when you do not know the ID\n" +
    "  'update'  — update any issue field, change state/assignee (workflow transition), or add a comment\n" +
    "  'search'  — find issues by project, assignee, state, or a raw YouTrack query string. Returns up to 42 results by default — if the response includes more matches than returned, use the 'limit' parameter or a more specific query.\n" +
    "  'link'    — create relationship links (Subtask, Depends, Relates, …) between existing issues\n" +
    "  'getAttachments' — retrieve file attachments for an issue\n" +
    "  'delete'  — permanently delete an issue by ID\n" +
    "  'getHistory' — retrieve the activity stream / change log for an issue (who changed what and when)\n" +
    "  'command' — apply a YouTrack command string to an issue (e.g. 'state In Progress priority Critical')",
  "issues",
  {
    action: {
      type: "string",
      description:
        "Action to perform: 'create', 'get', 'update', 'search', 'link', 'getAttachments', 'delete', 'getHistory', 'command'",
      enum: ["create", "get", "update", "search", "link", "getAttachments", "delete", "getHistory", "command"],
      required: true,
    },

    // ── create ────────────────────────────────────────────────────────────
    project: {
      type: "string",
      description:
        "Project key — uppercase letters and numbers only (e.g., 'TH', 'PROJ'). Required for 'create'. Optional filter for 'search'.",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: false,
    },
    summary: {
      type: "string",
      description:
        "Issue TITLE/HEADLINE — what appears in issue lists. Required for 'create'.",
      minLength: VALIDATION.MIN_SUMMARY_LENGTH,
      maxLength: VALIDATION.MAX_SUMMARY_LENGTH,
      required: false,
    },
    description: {
      type: "string",
      description:
        "Detailed BODY TEXT of the issue — full explanation, steps to reproduce, acceptance criteria, etc. Optional for 'create'.",
      maxLength: VALIDATION.MAX_DESCRIPTION_LENGTH,
      required: false,
    },
    type: {
      type: "string",
      description:
        "Issue type (e.g., 'Task', 'Bug', 'Epic', 'User Story'). Optional for 'create'.",
      required: false,
    },
    priority: {
      type: "string",
      description: "Issue priority. Optional for 'create'.",
      enum: ["Show-stopper", "Critical", "Major", "Normal"],
      required: false,
    },
    tags: {
      type: "array",
      description:
        "Array of tag names to apply to the issue (e.g., ['frontend', 'urgent']). Optional for 'create'.",
      items: { type: "string" },
      required: false,
    },

    // ── get / update / link / getAttachments / getHistory ────────────────
    id: {
      type: "string",
      description:
        "Issue ID (e.g., 'TH-123'). Required for 'get', 'update', 'getAttachments', 'delete', 'getHistory', and 'command'.",
      required: false,
    },

    // ── update ────────────────────────────────────────────────────────────
    fields: {
      type: "array",
      description:
        "Field updates for 'update' action — array of {name, value} pairs. Use 'Summary' for the title, 'Description' for body text, 'State', 'Priority', 'Assignee', etc.",
      required: false,
      items: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description:
              "Field name (e.g., 'Summary', 'Description', 'State', 'Priority', 'Assignee')",
          },
          value: {
            type: "string",
            description: "New field value",
          },
        },
        required: ["name", "value"],
      },
    },
    state: {
      type: "string",
      description:
        "Target state for workflow transition — shortcut for 'update' action (e.g., 'In Progress', 'Done', 'Blocked'). Also used as filter for 'search'.",
      required: false,
    },
    assignee: {
      type: "string",
      description:
        "For 'update': assignee login to set. Use 'unassign' to remove current assignee, 'me' to assign to yourself. For 'create'/'search': assignee login or 'me'.",
      required: false,
    },
    comment: {
      type: "string",
      description:
        "Optional comment to add when changing state/assignee in 'update' action, or to attach alongside a 'command' action. Supports markdown.",
      required: false,
    },

    // ── search ────────────────────────────────────────────────────────────
    query: {
      type: "string",
      description:
        "YouTrack Query Language string. When provided, all other search filters (project, state, assignee, etc.) are ignored.\n" +
        "Syntax rules:\n" +
        "  - Multi-word values MUST use {curly braces}: state: {In Progress}  NOT  state: In Progress\n" +
        "  - Single-word values can be unquoted: state: Open  or  state: Fixed\n" +
        "  - Field names are case-insensitive: State: = state: = STATE:\n" +
        "Examples:\n" +
        "  project: {MY PROJECT} state: Open          — open issues in a project\n" +
        "  project: PROJ #{Current sprint}             — current sprint issues\n" +
        "  assigned to: me state: {In Progress}        — my in-progress issues\n" +
        "  project: PROJ type: Bug priority: Critical  — critical bugs\n" +
        "  created: 2026-01-01 .. today                — issues created this year\n" +
        "  #PROJ-123                                   — find a specific issue\n" +
        "  project: PROJ #Unresolved assignee: me      — my unresolved issues\n" +
        "IMPORTANT: Use manageProjects getFieldValues first to discover valid state/type/priority values for the project — using wrong values returns 0 results with no error.",
      required: false,
    },
    recent: {
      type: "integer",
      description: "Show issues updated in the last N days ('search' only).",
      minimum: LIMITS.MIN_ISSUE_LIMIT,
      maximum: LIMITS.MAX_RECENT_DAYS,
      required: false,
    },
    unresolved: {
      type: "boolean",
      description: "Show only unresolved issues ('search' only).",
      required: false,
    },
    overdue: {
      type: "boolean",
      description: "Show only overdue issues ('search' only).",
      required: false,
    },
    limit: {
      type: "integer",
      description:
        "Maximum number of issues to return ('search' only). Defaults to 50. Max 200. If your query matches more issues than returned, narrow the query or increase this value.",
      default: LIMITS.DEFAULT_ISSUE_LIMIT,
      minimum: LIMITS.MIN_ISSUE_LIMIT,
      maximum: LIMITS.MAX_ISSUE_LIMIT,
      required: false,
    },

    // ── link ─────────────────────────────────────────────────────────────
    links: {
      type: "array",
      description:
        "Array of link specifications for 'link' action. Each entry creates a relationship between two existing issues.",
      required: false,
      items: {
        type: "object",
        properties: {
          from: {
            type: "string",
            description:
              "Source issue ID (e.g., 'TH-123'). For subtask links, this is the child issue.",
            required: true,
          },
          to: {
            type: "string",
            description:
              "Target issue ID (e.g., 'TH-456'). For subtask links, this is the parent issue.",
            required: true,
          },
          type: {
            type: "string",
            description:
              "Link type (e.g., 'Subtask', 'Depends', 'Relates', 'Duplicates', or project-specific types).",
            required: true,
          },
          direction: {
            type: "string",
            description:
              "Link direction: 'outward' (default, from→to) or 'inward' (to→from). For subtask links use 'outward' where from=child, to=parent.",
            enum: ["outward", "inward"],
            required: false,
          },
        },
        required: ["from", "to", "type"],
      },
    },

    // ── getHistory ────────────────────────────────────────────────────────
    top: {
      type: "integer",
      description:
        "Maximum number of activity events to return for 'getHistory' action. Defaults to 20. Max 100.",
      default: 20,
      minimum: 1,
      maximum: 100,
      required: false,
    },

    // ── command ───────────────────────────────────────────────────────────
    command: {
      type: "string",
      description:
        "YouTrack command string to apply to the issue (e.g. 'state In Progress priority Critical'). Used with 'command' action. Multi-word values do not need braces in command syntax.",
      required: false,
    },
    silent: {
      type: "boolean",
      description:
        "Suppress notifications when applying a command ('command' action only). Defaults to false.",
      required: false,
    },
    skipValidation: {
      type: "boolean",
      description:
        "Skip pre-flight validation of the command string via /api/commands/assist ('command' action only). Defaults to false.",
      required: false,
    },

    // ── getAttachments ────────────────────────────────────────────────────
    issueId: {
      type: "string",
      description: "Issue ID for 'getAttachments' action (e.g., 'TH-123').",
      required: false,
    },
    mimeType: {
      type: "string",
      description:
        "Filter attachments by MIME type prefix (e.g., 'image/', 'application/pdf'). Used with 'getAttachments'.",
      required: false,
    },
    attachmentType: {
      type: "string",
      description:
        "Filter attachments by category: 'images', 'documents', or 'all' (default). Used with 'getAttachments'.",
      default: "all",
      required: false,
    },
  },
  async (rawArgs) => {
    const args = rawArgs as { action: IssueAction } & Record<string, unknown>;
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
    title: "Manage YouTrack Issues",
    annotations: { readOnlyHint: false },
  }
);
