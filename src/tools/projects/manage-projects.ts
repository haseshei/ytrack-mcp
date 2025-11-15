// Manage projects tool with Agile template support

import { registerTool } from "../registry.js";
import * as Projects from "../../youtrack/projects.js";
import { VALIDATION } from "../../config/index.js";

registerTool(
  "manageProjects",
  "Create, retrieve, and list YouTrack projects with Agile template support. Use 'list' to get all projects, 'get' to retrieve detailed project information including states and members, 'create' to set up new projects with Scrum/Kanban templates, or 'assessCapabilities' to check project configuration for hierarchy and Agile features.",
  "projects",
  {
    action: {
      type: "string",
      description: "Action to perform: 'list', 'get', 'create', 'assessCapabilities'",
      enum: ["list", "get", "create", "assessCapabilities"],
      required: true
    },
    // For 'get' and 'assessCapabilities' actions
    projectKey: {
      type: "string",
      description: "Project key (e.g., 'TH') - required for 'get' and 'assessCapabilities' actions",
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
    // For 'create' action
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
    switch (action) {
      case "list":
        return Projects.listProjects();

      case "get":
        if (!projectKey) {
          throw new Error("projectKey is required for 'get' action");
        }
        
        const project = await Projects.getProject(projectKey);
        const result: any = { ...project };

        // Add optional metadata
        if (includeStates) {
          result.states = await Projects.getProjectStates(projectKey);
        }
        if (includeMembers) {
          result.members = await Projects.getProjectMembers(projectKey);
        }
        if (includeVersions) {
          result.versions = await Projects.getProjectVersions(projectKey);
        }
        if (includeStats) {
          result.stats = await Projects.getProjectStats(projectKey);
        }
        if (includeAgileConfig) {
          result.agileCapabilities = await Projects.assessProjectCapabilities(projectKey);
        }

        return result;

      case "assessCapabilities":
        if (!projectKey) {
          throw new Error("projectKey is required for 'assessCapabilities' action");
        }
        
        return Projects.assessProjectCapabilities(projectKey);

      case "create":
        if (!name || !key || !lead) {
          throw new Error("name, key, and lead are required for 'create' action");
        }

        const createOptions: Projects.ProjectCreationOptions = {
          name,
          key,
          description,
          template,
          workflow,
          visibility,
          lead,
          createAgileBoard
        };

        return Projects.createProject(createOptions);

      default:
        throw new Error(`Invalid action: ${action}. Must be one of: list, get, create, assessCapabilities`);
    }
  },
  {
    title: "Manage YouTrack Projects with Agile Support",
    annotations: { readOnlyHint: false }
  }
);
