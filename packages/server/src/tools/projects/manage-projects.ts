// Manage projects tool with Agile template support

import { registerTool } from "../registry.js";
import { getRepositoryContainer } from "../../ports/container.js";
import { ProjectCreationOptions } from "../../youtrack/projects.js";
import { VALIDATION } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";

registerTool(
  "manageProjects",
  "Create, retrieve, and list YouTrack projects with Agile template support. Use 'list' to get all projects, 'get' to retrieve detailed project information including states and members, 'create' to set up new projects with Scrum/Kanban templates, 'assessCapabilities' to check project configuration for hierarchy and Agile features, 'getFieldValues' to discover valid custom field values for a project (required before using searchIssues queries or bulk commands), or 'currentUser' to get details about the currently authenticated user.",
  "projects",
  {
    action: {
      type: "string",
      description: "Action to perform: 'list', 'get', 'create', 'assessCapabilities', 'getFieldValues', 'currentUser'",
      enum: ["list", "get", "create", "assessCapabilities", "getFieldValues", "currentUser"],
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
    }
  },
  async ({ action, projectKey, includeStates, includeMembers, includeVersions, includeStats, includeAgileConfig, name, key, description, template, workflow, visibility, lead, createAgileBoard = true }) => {
    const projects = getRepositoryContainer().projects;

    switch (action) {
      case "currentUser": {
        // TODO: migrate to port layer — currently calls YouTrack directly (see src/ports/)
        const { getCurrentUser } = await import("../../youtrack/users.js");
        return getCurrentUser();
      }

      case "list": {
        const projectList = await projects.list();
        return { projects: projectList, returned: projectList.length };
      }

      case "get": {
        if (!projectKey) throw new MCPError("projectKey is required for 'get' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT_KEY" });

        const project = await projects.get(projectKey);
        const result: any = { ...project };

        if (includeStates)      result.states            = await projects.getStates(projectKey);
        if (includeMembers)     result.members           = await projects.getMembers(projectKey);
        if (includeVersions)    result.versions          = await projects.getVersions(projectKey);
        if (includeStats)       result.stats             = await projects.getStats(projectKey);
        if (includeAgileConfig) result.agileCapabilities = await projects.assessCapabilities(projectKey);

        return result;
      }

      case "assessCapabilities":
        if (!projectKey) throw new MCPError("projectKey is required for 'assessCapabilities' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT_KEY" });
        return projects.assessCapabilities(projectKey);

      case "getFieldValues": {
        if (!projectKey) throw new MCPError("projectKey is required for 'getFieldValues' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT_KEY" });
        const result = await projects.getFieldValues(projectKey);
        return {
          ...result,
          note: "Use these field names and values when constructing searchIssues queries or bulk commands. Multi-word values must be wrapped in {curly braces} in YouTrack Query Language, e.g. state: {In Progress}",
        };
      }

      case "create": {
        if (!name || !key || !lead) throw new MCPError("name, key, and lead are required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_REQUIRED_FIELDS" });

        const createOptions: ProjectCreationOptions = { name, key, description, template, workflow, visibility, lead, createAgileBoard };
        return projects.create(createOptions);
      }

      default:
        throw new MCPError(`Invalid action: ${action}`, ErrorType.PARAMETER_ERROR, { code: "INVALID_ACTION", details: { validActions: ["list", "get", "create", "assessCapabilities", "getFieldValues", "currentUser"] } });
    }
  },
  {
    title: "Manage YouTrack Projects with Agile Support",
    annotations: { readOnlyHint: false }
  }
);
