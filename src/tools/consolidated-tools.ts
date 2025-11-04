// Consolidated tool definitions for optimized YouTrack MCP server

import { registerTool, toolRegistry } from "./registry.js";
import * as Issues from "../youtrack/issues.js";
import * as Projects from "../youtrack/projects.js";
import * as TimeTracking from "../youtrack/time-tracking.js";
import * as Workflow from "../youtrack/workflow.js";
import { YouTrackQueryBuilder } from "../youtrack/query-builder.js";

// Register categories
toolRegistry.registerCategory("issues", "Issue management and CRUD operations");
toolRegistry.registerCategory("projects", "Project management and information");
toolRegistry.registerCategory("workflow", "Issue workflow and assignment operations");
toolRegistry.registerCategory("time-tracking", "Time tracking and work item management");
toolRegistry.registerCategory("users", "User management and information");

// Enhanced searchIssues tool - replaces 8 separate search tools
registerTool(
  "searchIssues",
  "Search YouTrack issues with flexible filtering options. Replaces getMyIssues, getRecentIssues, getIssuesByProject, getIssuesByState, getUnresolvedIssues, getIssuesByAssignee, and getOverdueIssues.",
  "issues",
  {
    query: {
      type: "string",
      description: "YouTrack search query syntax (e.g., 'project: TH #Unresolved assignee: me'). If provided, other filters are ignored.",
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
      minimum: 1,
      maximum: 365,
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
      default: 50,
      minimum: 1,
      maximum: 200,
      required: false
    }
  },
  async ({ query, project, assignee, state, recent, unresolved, overdue, limit = 50 }) => {
    // If raw query provided, use it directly
    if (query) {
      return Issues.searchIssues(query);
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
    return Issues.searchIssues(builtQuery);
  },
  {
    title: "Search YouTrack Issues",
    annotations: { readOnlyHint: true }
  }
);

// Core issue operations (keep existing)
registerTool(
  "getIssue",
  "Get details for a specific YouTrack issue by its ID.",
  "issues",
  {
    id: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123').",
      required: true
    }
  },
  async ({ id }) => Issues.getIssue(id),
  {
    title: "Get Issue Details",
    annotations: { readOnlyHint: true }
  }
);

// Enhanced manageIssues tool with bulk capabilities
registerTool(
  "manageIssues",
  "Create single issues or structured task hierarchies with parent-child relationships. Supports bulk task creation with dependencies, priorities, and estimates.",
  "issues",
  {
    action: {
      type: "string",
      description: "Action to perform: 'create' for single issue, 'createHierarchy' for bulk task creation",
      enum: ["create", "createHierarchy"],
      required: true
    },
    project: {
      type: "string",
      description: "Project key (e.g., 'TH')",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: true
    },
    // For single issue creation
    summary: {
      type: "string",
      description: "Issue summary/title (required for 'create' action)",
      minLength: 3,
      maxLength: 255,
      required: false
    },
    description: {
      type: "string",
      description: "Detailed description of the issue (for 'create' action)",
      maxLength: 10000,
      required: false
    },
    type: {
      type: "string",
      description: "Issue type (for 'create' action). Common types: Epic, Story, User Story, Task, Bug, Feature",
      required: false
    },
    priority: {
      type: "string",
      description: "Issue priority (for 'create' action)",
      enum: ["Show-stopper", "Critical", "Major", "Normal"],
      required: false
    },
    assignee: {
      type: "string",
      description: "Assignee login (for 'create' action)",
      required: false
    },
    estimate: {
      type: "integer",
      description: "Time estimate in hours (for 'create' action)",
      minimum: 0,
      required: false
    },
    // For hierarchy creation
    tasks: {
      type: "array",
      description: "Array of tasks for hierarchy creation (required for 'createHierarchy' action)",
      required: false,
      items: {
        type: "object",
        properties: {
          summary: {
            type: "string",
            description: "Task title",
            minLength: 1,
            maxLength: 255
          },
          description: {
            type: "string",
            description: "Task description",
            maxLength: 10000
          },
          type: {
            type: "string",
            description: "Issue type. Common types: Epic, Story, User Story, Task, Bug, Feature"
          },
          priority: {
            type: "string",
            description: "Task priority",
            enum: ["Show-stopper", "Critical", "Major", "Normal"]
          },
          estimate: {
            type: "integer",
            description: "Time estimate in hours",
            minimum: 0
          },
          parent: {
            type: "string",
            description: "Parent task reference (use task summary or index)"
          },
          dependencies: {
            type: "array",
            description: "Array of dependent task references",
            items: { type: "string" }
          },
          assignee: {
            type: "string",
            description: "Assignee login"
          },
          tags: {
            type: "array",
            description: "Task tags",
            items: { type: "string" }
          }
        },
        required: ["summary", "type"]
      }
    },
    defaultAssignee: {
      type: "string",
      description: "Default assignee for all tasks in hierarchy (for 'createHierarchy' action)",
      required: false
    }
  },
  async ({ action, project, summary, description, type, priority, assignee, estimate, tasks, defaultAssignee }) => {
    switch (action) {
      case "create":
        if (!summary) {
          throw new Error("summary is required for 'create' action");
        }
        
        // Create single issue with enhanced fields
        const fields: Record<string, any> = {};
        if (type) fields.Type = { name: type, $type: "EnumBundleElement" };
        if (priority) fields.Priority = { name: priority, $type: "EnumBundleElement" };
        if (assignee) fields.Assignee = { login: assignee, $type: "User" };
        // Skip estimate for now - field name varies by YouTrack configuration
        // if (estimate) fields.Estimation = estimate;
        
        return Issues.createIssue(project, summary, description, fields);

      case "createHierarchy":
        if (!tasks || tasks.length === 0) {
          throw new Error("tasks array is required for 'createHierarchy' action");
        }
        
        // Import the bulk creation functionality
        const { createTaskHierarchy } = await import("../youtrack/bulk-operations.js");
        return createTaskHierarchy(project, tasks, defaultAssignee);

      default:
        throw new Error(`Invalid action: ${action}. Must be one of: create, createHierarchy`);
    }
  },
  {
    title: "Manage Issues and Task Hierarchies"
  }
);

registerTool(
  "updateIssue",
  "Update fields of an existing issue.",
  "issues",
  {
    id: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123').",
      required: true
    },
    fields: {
      type: "array",
      description: "Array of field updates.",
      required: true,
      items: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Field name (e.g., 'State', 'Assignee', 'Priority')"
          },
          value: {
            type: "string", 
            description: "New field value"
          }
        },
        required: ["name", "value"]
      }
    }
  },
  async ({ id, fields }) => {
    const fieldsObject: Record<string, any> = {};
    for (const field of fields) {
      fieldsObject[field.name] = field.value;
    }
    return Issues.updateIssue(id, fieldsObject);
  },
  {
    title: "Update Issue Fields"
  }
);

// manageProjects tool - consolidates listProjects, getProject, and createProject with Agile template support
registerTool(
  "manageProjects",
  "Create, retrieve, and list YouTrack projects with Agile template support and capability assessment. Consolidates listProjects, getProject, and createProject functionality.",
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
      maxLength: 100,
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
      maxLength: 1000,
      required: false
    },
    template: {
      type: "string",
      description: "Project template with Agile support: 'scrum', 'kanban', or 'basic' (create action only)",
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

// changeIssueState tool combining state changes and assignment
registerTool(
  "changeIssueState",
  "Change issue state and optionally assign it. Combines moveIssueToState, assignIssue, startWork, completeIssue, reopenIssue, and blockIssue functionality.",
  "workflow",
  {
    id: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123').",
      required: true
    },
    state: {
      type: "string",
      description: "Target state name (e.g., 'Backlog', 'In Progress', 'Done', 'Blocked')",
      required: true
    },
    assignee: {
      type: "string",
      description: "User login to assign the issue to (optional). Use 'unassign' to remove assignee.",
      required: false
    },
    comment: {
      type: "string",
      description: "Optional comment to add when changing state (useful for blocking reasons)",
      required: false
    }
  },
  async ({ id, state, assignee, comment }) => {
    // Change state first
    let issue = await Workflow.moveIssueToState(id, state);

    // Handle assignment
    if (assignee) {
      if (assignee === 'unassign') {
        issue = await Workflow.unassignIssue(id);
      } else {
        issue = await Workflow.assignIssue(id, assignee);
      }
    }

    // Add comment if provided
    if (comment) {
      const { addComment } = await import("../youtrack/comments.js");
      await addComment(id, comment);
    }

    return issue;
  },
  {
    title: "Change Issue State"
  }
);

// manageWorkItems tool with action-based operations
registerTool(
  "manageWorkItems",
  "Manage work items (time entries) with action-based operations. Replaces addWorkItem, getWorkItems, updateWorkItem, deleteWorkItem, logDevelopmentTime, logTestingTime, and logReviewTime.",
  "time-tracking",
  {
    action: {
      type: "string",
      description: "Action to perform: 'add', 'get', 'update', 'delete', 'total'",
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
      description: "Duration in minutes (required for add/update actions)",
      minimum: 1,
      required: false
    },
    description: {
      type: "string",
      description: "Work description (optional for add/update actions)",
      required: false
    },
    date: {
      type: "string",
      format: "date",
      description: "Date in YYYY-MM-DD format (optional for add action, defaults to today)",
      required: false
    },
    workType: {
      type: "string",
      description: "Type of work: 'Development', 'Testing', 'Code Review' (optional for add action, defaults to Development)",
      required: false
    },
    userLogin: {
      type: "string",
      description: "User login for filtering time spent (used with total action)",
      required: false
    }
  },
  async ({ action, issueId, workItemId, minutes, description, date, workType = "Development", userLogin }) => {
    switch (action) {
      case "add":
        if (!minutes) throw new Error("Minutes required for add action");
        
        // Use specialized methods for different work types
        if (workType === "Testing") {
          return TimeTracking.logTestingTime(issueId, minutes, description);
        } else if (workType === "Code Review") {
          return TimeTracking.logReviewTime(issueId, minutes, description);
        } else {
          return TimeTracking.addWorkItem(issueId, minutes, description, date);
        }

      case "get":
        return TimeTracking.getWorkItems(issueId);

      case "update":
        if (!workItemId) throw new Error("Work item ID required for update action");
        return TimeTracking.updateWorkItem(issueId, workItemId, minutes, description);

      case "delete":
        if (!workItemId) throw new Error("Work item ID required for delete action");
        await TimeTracking.deleteWorkItem(issueId, workItemId);
        return { success: true, message: "Work item deleted" };

      case "total":
        if (userLogin) {
          const totalMinutes = await TimeTracking.getTimeSpentByUser(issueId, userLogin);
          return { issueId, userLogin, totalMinutes, totalHours: Math.round(totalMinutes / 60 * 100) / 100 };
        } else {
          const totalMinutes = await TimeTracking.getTotalTimeSpent(issueId);
          return { issueId, totalMinutes, totalHours: Math.round(totalMinutes / 60 * 100) / 100 };
        }

      default:
        throw new Error(`Invalid action: ${action}. Must be one of: add, get, update, delete, total`);
    }
  },
  {
    title: "Manage Work Items"
  }
);

// manageComments tool - consolidates getComments and addComment
registerTool(
  "manageComments",
  "Get and add comments for YouTrack issues. Consolidates getComments and addComment functionality with action-based operations.",
  "issues",
  {
    action: {
      type: "string",
      description: "Action to perform: 'get' to retrieve comments, 'add' to create a new comment",
      enum: ["get", "add"],
      required: true
    },
    issueId: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123')",
      required: true
    },
    text: {
      type: "string",
      description: "Comment text (markdown allowed) - required for 'add' action",
      minLength: 1,
      maxLength: 5000,
      required: false
    }
  },
  async ({ action, issueId, text }) => {
    switch (action) {
      case "get":
        const { getIssueComments } = await import("../youtrack/comments.js");
        return getIssueComments(issueId);

      case "add":
        if (!text) {
          throw new Error("text is required for 'add' action");
        }
        const { addComment } = await import("../youtrack/comments.js");
        return addComment(issueId, text);

      default:
        throw new Error(`Invalid action: ${action}. Must be one of: get, add`);
    }
  },
  {
    title: "Manage Issue Comments"
  }
);

// Attachment management tool
registerTool(
  "getAttachments",
  "Get attachments for an issue with optional filtering. Replaces getAttachments, getAttachmentsByType, getImageAttachments, and getDocumentAttachments.",
  "issues",
  {
    issueId: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123').",
      required: true
    },
    mimeType: {
      type: "string",
      description: "Filter by MIME type (e.g., 'image/', 'application/pdf', 'text/')",
      required: false
    },
    type: {
      type: "string",
      description: "Filter by attachment type: 'images', 'documents', or 'all'",
      default: "all",
      required: false
    }
  },
  async ({ issueId, mimeType, type = "all" }) => {
    const { getAttachments } = await import("../youtrack/attachments.js");
    let attachments = await getAttachments(issueId);

    // Apply filters
    if (mimeType) {
      attachments = attachments.filter(att => att.mimeType?.startsWith(mimeType));
    } else if (type === "images") {
      attachments = attachments.filter(att => att.mimeType?.startsWith('image/'));
    } else if (type === "documents") {
      attachments = attachments.filter(att => 
        att.mimeType?.startsWith('application/') || 
        att.mimeType?.startsWith('text/')
      );
    }

    return attachments;
  },
  {
    title: "Get Issue Attachments",
    annotations: { readOnlyHint: true }
  }
);

// User management tools (essential ones only)
registerTool(
  "getCurrentUser",
  "Get details for the current authenticated user.",
  "users",
  {},
  async () => {
    const { getCurrentUser } = await import("../youtrack/users.js");
    return getCurrentUser();
  },
  {
    title: "Get Current User",
    annotations: { readOnlyHint: true }
  }
);

