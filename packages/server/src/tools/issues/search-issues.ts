// Search issues tool with flexible filtering options

import { registerTool } from "../registry.js";
import { getRepositoryContainer } from "../../ports/container.js";
import { YouTrackQueryBuilder } from "../../youtrack/query-builder.js";
import { LIMITS } from "../../config/index.js";

// Register category once for all issue tools (guard against double-registration)
// NOTE: category registration is idempotent in ToolRegistry.

registerTool(
  "searchIssues",
  "Search YouTrack issues with flexible filtering options. Use this to find issues by project, assignee, state, or custom criteria. Supports both simple filters and advanced YouTrack query syntax. Examples: find all unresolved issues in a project, get issues assigned to a user, find overdue tasks.",
  "issues",
  {
    query: {
      type: "string",
      description: "YouTrack search query syntax (e.g., 'project: TH #Unresolved assignee: me', 'State: {In Progress} Priority: Critical'). If provided, other filters are ignored. See YouTrack query documentation for advanced syntax.",
      required: false
    },
    project: {
      type: "string",
      description: "Filter by project key (e.g., 'TH')",
      required: false
    },
    assignee: {
      type: "string",
      description: "Filter by assignee login name. Use 'me' for current user.",
      required: false
    },
    state: {
      type: "string",
      description: "Filter by state name (e.g., 'Backlog', 'In Progress', 'Done')",
      required: false
    },
    recent: {
      type: "integer",
      description: "Show issues updated in last N days",
      minimum: LIMITS.MIN_ISSUE_LIMIT,
      maximum: LIMITS.MAX_RECENT_DAYS,
      required: false
    },
    unresolved: {
      type: "boolean",
      description: "Show only unresolved issues",
      required: false
    },
    overdue: {
      type: "boolean",
      description: "Show only overdue issues",
      required: false
    },
    limit: {
      type: "integer",
      description: "Maximum number of issues to return",
      default: LIMITS.DEFAULT_ISSUE_LIMIT,
      minimum: LIMITS.MIN_ISSUE_LIMIT,
      maximum: LIMITS.MAX_ISSUE_LIMIT,
      required: false
    }
  },
  async ({ query, project, assignee, state, recent, unresolved, overdue, limit = LIMITS.DEFAULT_ISSUE_LIMIT }) => {
    const issues = getRepositoryContainer().issues;

    // If raw query provided, use it directly
    if (query) {
      return issues.search(query);
    }

    // Build query using filters
    const builder = new YouTrackQueryBuilder();

    if (project) builder.inProject(project);
    if (assignee) {
      if (assignee === 'me') {
        builder.assignedToMe();
      } else {
        builder.assignedTo(assignee);
      }
    }
    if (state) builder.withState(state);
    if (recent) builder.updatedWithin(recent, 'days');
    if (unresolved) builder.unresolved();
    if (overdue) builder.overdue();

    builder.limit(limit).orderBy('updated');

    const { query: builtQuery } = builder.build();
    return issues.search(builtQuery);
  },
  {
    title: "Search YouTrack Issues",
    annotations: { readOnlyHint: true }
  }
);
