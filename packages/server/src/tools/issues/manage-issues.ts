/**
 * manageIssues — consolidated single-issue tool.
 *
 * Replaces: createIssue, getIssue, updateIssue, searchIssues,
 *           linkIssues, changeIssueState, getAttachments
 *
 * Actions:
 *   create         — create a single issue
 *   get            — fetch full issue details by ID
 *   update         — update fields, change state/assignee, optionally add comment
 *   search         — search / filter issues
 *   link           — create links between existing issues
 *   getAttachments — retrieve file attachments for an issue
 */

import { registerTool } from "../registry.js";
import { getRepositoryContainer } from "../../ports/container.js";
import { YouTrackIssue } from "../../youtrack/types.js";
import {
  validateIssueCreation,
  validateProjectKey,
  CreateIssueParams,
} from "../validation/issue-validation.js";
import { YouTrackQueryBuilder } from "../../youtrack/query-builder.js";
import { VALIDATION, LIMITS } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { createLogger, LogLevel } from "../../logging/logger.js";
// TODO: migrate to port layer — currently calls YouTrack directly (see src/ports/)
import { createLink, validateIssueIds, LinkDirection } from "../../youtrack/issue-links.js";
import * as Workflow from "../../youtrack/workflow.js";

const logger = createLogger("ManageIssues", LogLevel.INFO);

registerTool(
  "manageIssues",
  "Manage YouTrack issues with a single tool. " +
    "Actions:\n" +
    "  'create'  — create a single issue in a project (use 'bulkIssues' for multiple issues at once)\n" +
    "  'get'     — fetch full details for a known issue ID; use 'search' when you do not know the ID\n" +
    "  'update'  — update any issue field, change state/assignee (workflow transition), or add a comment\n" +
    "  'search'  — find issues by project, assignee, state, or a raw YouTrack query string. Returns up to 42 results by default — if the response includes more matches than returned, use the 'limit' parameter or a more specific query.\n" +
    "  'link'    — create relationship links (Subtask, Depends, Relates, …) between existing issues\n" +
    "  'getAttachments' — retrieve file attachments for an issue",
  "issues",
  {
    action: {
      type: "string",
      description:
        "Action to perform: 'create', 'get', 'update', 'search', 'link', 'getAttachments'",
      enum: ["create", "get", "update", "search", "link", "getAttachments"],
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

    // ── get / update / link / getAttachments ─────────────────────────────
    id: {
      type: "string",
      description:
        "Issue ID (e.g., 'TH-123'). Required for 'get', 'update', and 'getAttachments'.",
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
        "Optional comment to add when changing state/assignee in 'update' action. Supports markdown.",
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
  async ({
    action,
    // create
    project,
    summary,
    description,
    type,
    priority,
    assignee,
    tags,
    // get / update
    id,
    // update
    fields,
    state,
    comment,
    // search
    query,
    recent,
    unresolved,
    overdue,
    limit = LIMITS.DEFAULT_ISSUE_LIMIT,
    // link
    links,
    // getAttachments
    issueId,
    mimeType,
    attachmentType = "all",
  }) => {
    switch (action) {
      // ── create ──────────────────────────────────────────────────────────
      case "create": {
        if (!project) throw new MCPError("project is required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT" });
        if (!summary) throw new MCPError("summary is required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_SUMMARY" });

        const params: CreateIssueParams = { project, summary, description, type, priority, assignee, state, tags };
        validateIssueCreation(params);

        const customFields: Record<string, any> = {};
        if (type)       customFields.Type     = { name: type,     $type: "EnumBundleElement" };
        if (priority)   customFields.Priority = { name: priority, $type: "EnumBundleElement" };
        if (assignee)   customFields.Assignee = { login: assignee, $type: "User" };
        if (state)      customFields.State    = { name: state,    $type: "StateBundleElement" };
        if (tags && tags.length > 0) customFields.Tags = tags.map((tag: string) => ({ name: tag }));

        return getRepositoryContainer().issues.create(project, summary, { description, ...customFields });
      }

      // ── get ─────────────────────────────────────────────────────────────
      case "get": {
        if (!id) throw new MCPError("id is required for 'get' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ID" });
        return getRepositoryContainer().issues.get(id);
      }

      // ── update ──────────────────────────────────────────────────────────
      case "update": {
        if (!id) throw new MCPError("id is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ID" });

        const issueRepo = getRepositoryContainer().issues;
        let issue: YouTrackIssue | undefined;

        // Apply arbitrary field updates first
        if (fields && fields.length > 0) {
          const fieldsObject: Record<string, any> = {};
          for (const field of fields) {
            fieldsObject[field.name] = field.value;
          }
          issue = await issueRepo.update(id, fieldsObject);
        }

        // Apply state / assignee shortcuts (from changeIssueState)
        if (state) {
          issue = await Workflow.moveIssueToState(id, state);
        }
        if (assignee) {
          if (assignee === "unassign") {
            issue = await Workflow.unassignIssue(id);
          } else {
            issue = await Workflow.assignIssue(id, assignee);
          }
        }

        // Add optional comment
        if (comment) {
          // TODO: migrate to port layer — currently calls YouTrack directly
          const { addComment } = await import("../../youtrack/comments.js");
          await addComment(id, comment);
        }

        // If nothing was explicitly done, do a no-op get so we still return the issue
        if (!fields?.length && !state && !assignee) {
          issue = await issueRepo.get(id);
        }

        return issue;
      }

      // ── search ──────────────────────────────────────────────────────────
      case "search": {
        const issueRepo = getRepositoryContainer().issues;
        const requestedLimit = limit ?? LIMITS.DEFAULT_ISSUE_LIMIT;
        const fetchLimit = requestedLimit + 1; // +1 detects whether more results exist

        let searchQuery: string;
        let searchTop: number;

        if (query) {
          searchQuery = query;
          searchTop = fetchLimit;
        } else {
          const builder = new YouTrackQueryBuilder();
          if (project)    builder.inProject(project);
          if (assignee) {
            if (assignee === "me") builder.assignedToMe();
            else                   builder.assignedTo(assignee);
          }
          if (state)      builder.withState(state);
          if (recent)     builder.updatedWithin(recent, "days");
          if (unresolved) builder.unresolved();
          if (overdue)    builder.overdue();
          builder.limit(fetchLimit).orderBy("updated");
          const built = builder.build();
          searchQuery = built.query;
          searchTop = built.top ?? fetchLimit;
        }

        const raw = await issueRepo.search(searchQuery, searchTop);
        const hasMore = raw.length > requestedLimit;
        const issues = hasMore ? raw.slice(0, requestedLimit) : raw;

        return {
          issues,
          returned: issues.length,
          hasMore,
          ...(hasMore && {
            note: `More results exist. Narrow your query or increase 'limit' (max ${LIMITS.MAX_ISSUE_LIMIT}) to retrieve them.`,
          }),
        };
      }

      // ── link ────────────────────────────────────────────────────────────
      case "link": {
        if (!links || links.length === 0) {
          throw new MCPError("links array is required and cannot be empty for 'link' action", ErrorType.PARAMETER_ERROR, {
            code: "EMPTY_LINKS_ARRAY",
            suggestions: ["Provide at least one link specification: { from, to, type }"],
          });
        }

        logger.info("Starting link creation", { linkCount: links.length });

        // Collect all unique issue IDs
        const allIssueIds = new Set<string>();
        links.forEach((link: any) => {
          allIssueIds.add(link.from);
          allIssueIds.add(link.to);
        });

        // Validate that all issue IDs exist
        const validation = await validateIssueIds(Array.from(allIssueIds));
        if (validation.invalid.length > 0) {
          throw new MCPError(
            `Cannot create links: ${validation.invalid.length} issue ID(s) do not exist: ${validation.invalid.join(", ")}`,
            ErrorType.PARAMETER_ERROR,
            {
              code: "INVALID_ISSUE_IDS",
              details: { invalidIssueIds: validation.invalid, validIssueIds: validation.valid },
              suggestions: [
                "Verify that all issue IDs exist in YouTrack",
                "Use the 'search' action to find valid issue IDs",
              ],
            }
          );
        }

        // TODO: migrate to port layer — currently calls YouTrack directly
        const results = await Promise.allSettled(
          links.map(async (link: any) => {
            const direction: LinkDirection = link.direction || "outward";
            await createLink(link.from, link.to, link.type, direction);
            return { from: link.from, to: link.to, type: link.type, direction };
          })
        );

        const linkResults: any[] = [];
        const missingLinkTypes = new Set<string>();

        results.forEach((result, index) => {
          const link = links[index];
          if (result.status === "fulfilled") {
            linkResults.push({ from: link.from, to: link.to, type: link.type, status: "created" });
          } else {
            const errorMessage = result.reason instanceof Error ? result.reason.message : String(result.reason);
            linkResults.push({ from: link.from, to: link.to, type: link.type, status: "failed", error: errorMessage });
            if (
              errorMessage.toLowerCase().includes("link type") ||
              errorMessage.toLowerCase().includes("not found") ||
              errorMessage.toLowerCase().includes("unavailable")
            ) {
              missingLinkTypes.add(link.type);
            }
          }
        });

        const successfulLinks = linkResults.filter((l) => l.status === "created").length;
        const failedLinks = linkResults.filter((l) => l.status === "failed").length;

        return {
          links: linkResults,
          summary: { totalLinks: links.length, successfulLinks, failedLinks },
          configurationIssues: {
            missingLinkTypes: Array.from(missingLinkTypes),
            invalidIssueIds: [],
          },
        };
      }

      // ── getAttachments ──────────────────────────────────────────────────
      case "getAttachments": {
        const targetId = issueId || id;
        if (!targetId) {
          throw new MCPError("issueId is required for 'getAttachments' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ISSUE_ID" });
        }

        // TODO: migrate to port layer — currently calls YouTrack directly
        const { getAttachments } = await import("../../youtrack/attachments.js");
        let attachments = await getAttachments(targetId);

        if (mimeType) {
          attachments = attachments.filter((att: any) => att.mimeType?.startsWith(mimeType));
        } else if (attachmentType === "images") {
          attachments = attachments.filter((att: any) => att.mimeType?.startsWith("image/"));
        } else if (attachmentType === "documents") {
          attachments = attachments.filter(
            (att: any) => att.mimeType?.startsWith("application/") || att.mimeType?.startsWith("text/")
          );
        }

        return attachments;
      }

      default:
        throw new MCPError(`Invalid action: ${action}`, ErrorType.PARAMETER_ERROR, {
          code: "INVALID_ACTION",
          suggestions: ["Valid actions: create, get, update, search, link, getAttachments"],
        });
    }
  },
  {
    title: "Manage YouTrack Issues",
    annotations: { readOnlyHint: false },
  }
);
