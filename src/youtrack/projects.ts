// Project management operations

import { getYouTrackClient } from "./client.js";
import { Project, User } from "./types.js";
import { MCPError, ErrorType } from "../error-handling.js";

const client = () => getYouTrackClient();

// Project creation interface
export interface ProjectCreationOptions {
  name: string;                    // Human-readable project name
  key: string;                     // Short project identifier (e.g., "MYPROJ")
  description?: string;            // Project description
  template?: string;               // Optional project template
  workflow?: string;               // Workflow configuration
  visibility?: 'private' | 'public'; // Project visibility
  lead?: string;                   // Project lead user
}

export interface ProjectCreationResult {
  id: string;                      // YouTrack project ID
  key: string;                     // Project key
  url: string;                     // Direct project URL
  status: 'created' | 'exists';    // Creation status
  initialTasks?: string[];         // IDs of any initial tasks created
}

export async function listProjects(): Promise<Project[]> {
  const fields = client().getStandardFields('project');
  return client().request(`/api/admin/projects?fields=${fields}`);
}

export async function getProject(projectKey: string): Promise<Project> {
  const projects = await listProjects();
  const project = projects.find(p => p.shortName === projectKey);
  if (!project) throw new Error(`Project not found: ${projectKey}`);
  return project;
}

export async function getProjectStates(projectKey: string): Promise<any[]> {
  const project = await getProject(projectKey);
  return client().request(
    `/api/admin/projects/${project.id}/customFields?fields=field(name,fieldType(valueType)),bundle(values(name))`
  );
}

export async function getProjectMembers(projectKey: string): Promise<User[]> {
  const project = await getProject(projectKey);
  const result = await client().request(
    `/api/admin/projects/${project.id}/team?fields=users(login,fullName,email)`
  );
  return result.users || [];
}

export async function getProjectVersions(projectKey: string): Promise<any[]> {
  const project = await getProject(projectKey);
  return client().request(
    `/api/admin/projects/${project.id}/versions?fields=name,description,released,releaseDate`
  );
}

// Project statistics
export async function getProjectStats(projectKey: string): Promise<any> {
  const { YouTrackQueryBuilder } = await import("./query-builder.js");
  
  // Get various counts
  const totalQuery = YouTrackQueryBuilder.projectIssues(projectKey).build();
  const openQuery = new YouTrackQueryBuilder().inProject(projectKey).unresolved().build();
  const overdueQuery = YouTrackQueryBuilder.overdueIssues(projectKey).build();
  
  const [total, open, overdue] = await Promise.all([
    client().request(`/api/issues?query=${encodeURIComponent(totalQuery.query)}&top=0`),
    client().request(`/api/issues?query=${encodeURIComponent(openQuery.query)}&top=0`),
    client().request(`/api/issues?query=${encodeURIComponent(overdueQuery.query)}&top=0`)
  ]);
  
  return {
    projectKey,
    totalIssues: total.length,
    openIssues: open.length,
    overdueIssues: overdue.length,
    completedIssues: total.length - open.length
  };
}

// Create a new YouTrack project
export async function createProject(options: ProjectCreationOptions): Promise<ProjectCreationResult> {
  // Validate project key format
  if (!/^[A-Z][A-Z0-9]*$/.test(options.key)) {
    throw new MCPError(
      `Invalid project key format: ${options.key}. Must start with uppercase letter and contain only uppercase letters and numbers.`,
      ErrorType.PARAMETER_ERROR,
      {
        code: "INVALID_PROJECT_KEY",
        details: {
          providedKey: options.key,
          expectedFormat: "^[A-Z][A-Z0-9]*$"
        },
        suggestions: [
          "Use only uppercase letters and numbers",
          "Start with an uppercase letter",
          "Example: 'MYPROJ', 'TEST123', 'WEBAPP'"
        ]
      }
    );
  }

  // Check if project already exists
  try {
    const existingProject = await getProject(options.key);
    if (existingProject) {
      return {
        id: existingProject.id,
        key: existingProject.shortName,
        url: `${process.env.YT_BASE}/projects/${existingProject.shortName}`,
        status: 'exists'
      };
    }
  } catch (error) {
    // Project doesn't exist, continue with creation
  }

  // Get current user as default leader if none specified
  let projectLeader = options.lead;
  if (!projectLeader) {
    try {
      const { getCurrentUser } = await import("./users.js");
      const currentUser = await getCurrentUser();
      projectLeader = currentUser.login;
    } catch (error) {
      throw new MCPError(
        "Unable to determine project leader. Please specify a lead user or ensure you have valid authentication.",
        ErrorType.AUTHENTICATION_ERROR,
        {
          code: "MISSING_PROJECT_LEADER",
          details: {
            originalError: error instanceof Error ? error.message : String(error)
          },
          suggestions: [
            "Specify a lead parameter with a valid user login",
            "Ensure your YouTrack token has proper permissions",
            "Check if the current user can be retrieved"
          ]
        }
      );
    }
  }

  // Prepare project data
  const projectData: any = {
    shortName: options.key,
    name: options.name,
    description: options.description || '',
    leader: { login: projectLeader, $type: 'User' },
    $type: 'Project'
  };

  try {
    // Create the project
    const createdProject = await client().request('/api/admin/projects', {
      method: 'POST',
      body: projectData
    });

    // Apply template if specified
    if (options.template) {
      await applyProjectTemplate(createdProject.id, options.template);
    }

    // Set workflow if specified
    if (options.workflow) {
      await setProjectWorkflow(createdProject.id, options.workflow);
    }

    return {
      id: createdProject.id,
      key: createdProject.shortName,
      url: `${process.env.YT_BASE}/projects/${createdProject.shortName}`,
      status: 'created'
    };

  } catch (error) {
    if (error instanceof MCPError) {
      throw error;
    }

    // Handle specific YouTrack project creation errors
    const errorMessage = error instanceof Error ? error.message : String(error);
    
    if (errorMessage.includes('already exists') || errorMessage.includes('duplicate')) {
      throw new MCPError(
        `Project with key '${options.key}' already exists`,
        ErrorType.VALIDATION_ERROR,
        {
          code: "PROJECT_ALREADY_EXISTS",
          details: {
            projectKey: options.key,
            originalError: errorMessage
          },
          suggestions: [
            "Choose a different project key",
            "Check existing projects with listProjects",
            "Use getProject to check if project exists"
          ]
        }
      );
    }

    if (errorMessage.includes('permission') || errorMessage.includes('access')) {
      throw new MCPError(
        "Insufficient permissions to create projects",
        ErrorType.PERMISSION_ERROR,
        {
          code: "PROJECT_CREATION_FORBIDDEN",
          details: {
            originalError: errorMessage
          },
          suggestions: [
            "Check if your YouTrack token has project creation permissions",
            "Contact YouTrack administrator for project creation rights",
            "Verify you have admin or project creator role"
          ]
        }
      );
    }

    throw new MCPError(
      `Failed to create project: ${errorMessage}`,
      ErrorType.YOUTRACK_API_ERROR,
      {
        code: "PROJECT_CREATION_FAILED",
        details: {
          projectData,
          originalError: errorMessage
        },
        suggestions: [
          "Check project name and key are valid",
          "Verify YouTrack server is accessible",
          "Review project creation requirements"
        ]
      }
    );
  }
}

// Apply project template (placeholder for future implementation)
async function applyProjectTemplate(projectId: string, templateName: string): Promise<void> {
  // This would integrate with YouTrack's project template system
  // For now, we'll just log that a template was requested
  console.log(`Template '${templateName}' requested for project ${projectId} - not yet implemented`);
}

// Set project workflow (placeholder for future implementation)
async function setProjectWorkflow(projectId: string, workflowName: string): Promise<void> {
  // This would configure the project's workflow
  // For now, we'll just log that a workflow was requested
  console.log(`Workflow '${workflowName}' requested for project ${projectId} - not yet implemented`);
}