/**
 * manageProjects — consolidated project tool.
 *
 * Actions: list · get · create · assessCapabilities · getFieldValues · currentUser · userSearch · checkPermissions · savedSearches
 *
 * Each action is implemented as a class in ./actions/. This file owns only
 * the MCP parameter schema and the single-line dispatch table.
 */

import { registerTool } from "../registry.js";
import { VALIDATION } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { ListProjectsAction } from "./actions/list-projects-action.js";
import { GetProjectAction } from "./actions/get-project-action.js";
import { CreateProjectAction } from "./actions/create-project-action.js";
import { AssessCapabilitiesAction } from "./actions/assess-capabilities-action.js";
import { GetFieldValuesAction } from "./actions/get-field-values-action.js";
import { CurrentUserAction } from "./actions/current-user-action.js";
import { UserSearchAction } from "./actions/user-search-action.js";
import { CheckPermissionsAction } from "./actions/check-permissions-action.js";
import { SavedSearchesAction } from "./actions/saved-searches-action.js";

// ── Dispatch table ─────────────────────────────────────────────────────────

const ACTION_HANDLERS = {
  list:               new ListProjectsAction(),
  get:                new GetProjectAction(),
  create:             new CreateProjectAction(),
  assessCapabilities: new AssessCapabilitiesAction(),
  getFieldValues:     new GetFieldValuesAction(),
  currentUser:        new CurrentUserAction(),
  userSearch:         new UserSearchAction(),
  checkPermissions:   new CheckPermissionsAction(),
  savedSearches:      new SavedSearchesAction(),
} as const;

type ProjectAction = keyof typeof ACTION_HANDLERS;

// ── Tool registration ──────────────────────────────────────────────────────

registerTool(
  "manageProjects",
  "Create, retrieve, and list YouTrack projects with Agile template support. Use 'list' to get all projects, 'get' to retrieve detailed project information including states and members, 'create' to set up new projects with Scrum/Kanban templates, 'assessCapabilities' to check project configuration for hierarchy and Agile features, 'getFieldValues' to discover valid custom field values for a project (required before using searchIssues queries or bulk commands), 'currentUser' to get details about the currently authenticated user, 'userSearch' to look up YouTrack users by name or login (useful before assigning issues), 'checkPermissions' to verify what roles and permissions are available in a project before attempting writes, or 'savedSearches' to list team-defined named filters/saved queries that can be reused in issue searches.",
  "projects",
  {
    action: {
      type: "string",
      description: "Action to perform: 'list', 'get', 'create', 'assessCapabilities', 'getFieldValues', 'currentUser', 'userSearch', 'checkPermissions', 'savedSearches'",
      enum: ["list", "get", "create", "assessCapabilities", "getFieldValues", "currentUser", "userSearch", "checkPermissions", "savedSearches"],
      required: true
    },
    projectKey: {
      type: "string",
      description: "Project key (e.g., 'TH') - required for 'get', 'assessCapabilities', and 'getFieldValues' actions",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: false
    },
    includeStates: {
      type: "boolean",
      description: "Include available states/statuses for the project (get action only)",
      required: false
    },
    includeMembers: {
      type: "boolean",
      description: "Include team members for the project (get action only)",
      required: false
    },
    includeVersions: {
      type: "boolean",
      description: "Include versions/releases for the project (get action only)",
      required: false
    },
    includeStats: {
      type: "boolean",
      description: "Include project statistics (issue counts) (get action only)",
      required: false
    },
    includeAgileConfig: {
      type: "boolean",
      description: "Include Agile configuration details (get action only)",
      required: false
    },
    name: {
      type: "string",
      description: "Human-readable project name - required for 'create' action",
      minLength: 1,
      maxLength: VALIDATION.MAX_PROJECT_NAME_LENGTH,
      required: false
    },
    key: {
      type: "string",
      description: "Short project identifier (e.g., 'MYPROJ') - required for 'create' action",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: false
    },
    description: {
      type: "string",
      description: "Project description (create action only)",
      maxLength: VALIDATION.MAX_PROJECT_DESCRIPTION_LENGTH,
      required: false
    },
    template: {
      type: "string",
      description: "Project template: 'scrum' (sprint-based with backlog), 'kanban' (continuous flow board), or 'basic' (simple issue tracking). Scrum and Kanban templates automatically configure Agile boards. (create action only)",
      enum: ["scrum", "kanban", "basic"],
      required: false
    },
    workflow: {
      type: "string",
      description: "Workflow configuration (create action only)",
      required: false
    },
    visibility: {
      type: "string",
      description: "Project visibility (create action only)",
      enum: ["private", "public"],
      required: false
    },
    lead: {
      type: "string",
      description: "Project lead user login - required for 'create' action",
      required: false
    },
    createAgileBoard: {
      type: "boolean",
      description: "Whether to create Agile board automatically when using Scrum/Kanban templates (create action only, default: true)",
      default: true,
      required: false
    },
    query: {
      type: "string",
      description: "Search query string - required for 'userSearch' action (matches login, full name, or email)",
      required: false
    },
    top: {
      type: "integer",
      description: "Maximum number of results to return for 'userSearch' or 'savedSearches' action (default: 10 for userSearch, 50 for savedSearches; max: 50)",
      minimum: 1,
      maximum: 50,
      required: false
    },
    project: {
      type: "string",
      description: "Project shortName (e.g., 'CI') - required for 'checkPermissions' action",
      required: false
    }
  },
  async (rawArgs) => {
    const args = rawArgs as { action: ProjectAction } & Record<string, unknown>;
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
    title: "Manage YouTrack Projects with Agile Support",
    annotations: { readOnlyHint: false }
  }
);
