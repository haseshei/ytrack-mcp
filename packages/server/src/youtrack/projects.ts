// Project management operations

import { getYouTrackClient } from "./client.js";
import { Project, User } from "./types.js";
import { MCPError, ErrorType } from "../error-handling.js";
import { VALIDATION } from "../config/index.js";
import { createLogger, LogLevel } from "../logging/logger.js";
import { invalidateProjectCache, invalidateProjectCustomFieldsCache, findProjectByKeyCached, getProjectCustomFieldsCached } from "./metadata-cache-integration.js";

const client = () => getYouTrackClient();
const logger = createLogger('Projects', LogLevel.INFO);

// Project creation interface
export interface ProjectCreationOptions {
  name: string;                    // Human-readable project name
  key: string;                     // Short project identifier (e.g., "MYPROJ")
  description?: string;            // Project description
  template?: 'scrum' | 'kanban' | 'basic'; // Project template with Agile support
  workflow?: string;               // Workflow configuration
  visibility?: 'private' | 'public'; // Project visibility
  lead: string;                    // Project lead user (required)
  createAgileBoard?: boolean;      // Whether to create Agile board automatically
}

export interface ProjectCreationResult {
  id: string;                      // YouTrack project ID
  key: string;                     // Project key
  url: string;                     // Direct project URL
  status: 'created' | 'exists';    // Creation status
  agileConfiguration: {
    isAgileEnabled: boolean;       // Whether Agile features are available
    availableIssueTypes: string[]; // Available issue types (Epic, Story, Task, Bug)
    hasParentChildFields: boolean; // Whether parent-child relationships are configured
    hasDependencyFields: boolean;  // Whether dependency fields are available
    boardUrl?: string;             // Agile board URL if created
  };
  initialTasks?: string[];         // IDs of any initial tasks created
}

// Project capability assessment interface
export interface ProjectCapabilities {
  projectKey: string;              // Project identifier
  isAgileEnabled: boolean;         // Whether Agile features are configured
  availableIssueTypes: string[];   // Available issue types in project
  customFields: {
    parentChild: string[];         // Available parent-child field names
    dependencies: string[];        // Available dependency field names
    estimation: string[];          // Available estimation field names
  };
  workflows: {
    states: string[];              // Available workflow states
    transitions: Record<string, string[]>; // Available state transitions
  };
  agileBoards: Array<{
    id: string;                    // Board ID
    name: string;                  // Board name
    type: 'scrum' | 'kanban';      // Board type
    url: string;                   // Board URL
  }>;
  recommendations?: string[];      // Configuration recommendations if Agile not fully set up
}

export interface ProjectField {
  name: string;
  type: string;
  values: string[];
}

export interface ProjectFieldValues {
  projectKey: string;
  fields: ProjectField[];
}

export async function getProjectFieldValues(projectKey: string): Promise<ProjectFieldValues> {
  const projectId = await findProjectByKeyCached(projectKey);
  const rawFields = await getProjectCustomFieldsCached(projectId);

  const fields: ProjectField[] = rawFields.map((cf: any) => {
    const name: string = cf.field?.name ?? cf.name ?? 'Unknown';
    const type: string = cf.field?.fieldType?.valueType ?? cf.fieldType?.valueType ?? 'unknown';
    const values: string[] = (cf.bundle?.values ?? [])
      .map((v: any) => v.name as string)
      .filter(Boolean);
    return { name, type, values };
  });

  return { projectKey, fields };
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
  // Validate required fields
  if (!options.lead) {
    throw new MCPError(
      "Project lead is required for project creation",
      ErrorType.PARAMETER_ERROR,
      {
        code: "MISSING_PROJECT_LEAD",
        details: {
          providedOptions: options
        },
        suggestions: [
          "Specify a lead parameter with a valid user login",
          "Use getCurrentUser to get your own login if you want to be the lead"
        ]
      }
    );
  }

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
      // Get capabilities for existing project
      const capabilities = await assessProjectCapabilities(options.key);
      
      return {
        id: existingProject.id,
        key: existingProject.shortName,
        url: `${process.env.YT_BASE}/projects/${existingProject.shortName}`,
        status: 'exists',
        agileConfiguration: {
          isAgileEnabled: capabilities.isAgileEnabled,
          availableIssueTypes: capabilities.availableIssueTypes,
          hasParentChildFields: capabilities.customFields.parentChild.length > 0,
          hasDependencyFields: capabilities.customFields.dependencies.length > 0,
          boardUrl: capabilities.agileBoards.length > 0 ? capabilities.agileBoards[0].url : undefined
        }
      };
    }
  } catch (error) {
    // Project doesn't exist, continue with creation
  }

  // Prepare project data
  const projectData: any = {
    shortName: options.key,
    name: options.name,
    description: options.description || '',
    leader: { login: options.lead, $type: 'User' },
    $type: 'Project'
  };

  try {
    // Create the project with template parameter if specified
    let endpoint = '/api/admin/projects?fields=id,shortName,name,leader(id,login,name)';
    if (options.template && (options.template === 'scrum' || options.template === 'kanban')) {
      endpoint += `&template=${options.template}`;
    }
    
    const createdProject = await client().request(endpoint, {
      method: 'POST',
      body: projectData
    });

    let agileConfiguration: ProjectCreationResult['agileConfiguration'] = {
      isAgileEnabled: false,
      availableIssueTypes: ['Task'],
      hasParentChildFields: false,
      hasDependencyFields: false,
      boardUrl: undefined
    };

    // Apply Agile template if specified
    if (options.template && (options.template === 'scrum' || options.template === 'kanban')) {
      agileConfiguration = await applyAgileTemplate(createdProject.id, options.template, options.createAgileBoard !== false);
    }

    // Set workflow if specified
    if (options.workflow) {
      await setProjectWorkflow(createdProject.id, options.workflow);
    }

    // Invalidate cache for the newly created project
    invalidateProjectCache(createdProject.shortName);

    return {
      id: createdProject.id,
      key: createdProject.shortName,
      url: `${process.env.YT_BASE}/projects/${createdProject.shortName}`,
      status: 'created',
      agileConfiguration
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

// Assess project capabilities for Agile configuration
export async function assessProjectCapabilities(projectKey: string): Promise<ProjectCapabilities> {
  const project = await getProject(projectKey);
  
  // Get available issue types
  const issueTypes = await getProjectIssueTypes(project.id);
  
  // Get custom fields
  const customFields = await getProjectCustomFields(project.id);
  
  // Get workflow states
  const workflowStates = await getProjectWorkflowStates(project.id);
  
  // Get Agile boards
  const agileBoards = await getProjectAgileBoards(project.id);
  
  // Analyze capabilities
  const availableIssueTypes = issueTypes.map(type => type.name);
  const hasAgileTypes = ['Epic', 'Story', 'User Story'].some(type => availableIssueTypes.includes(type));
  const hasEstimationFields = customFields.some(field => 
    field.name.toLowerCase().includes('estimat') ||
    field.name.toLowerCase().includes('effort') ||
    field.name === 'Story Points' ||
    field.name === 'Original estimation'
  );
  
  const parentChildFields = customFields.filter(field => 
    field.name.toLowerCase().includes('parent') || 
    field.name.toLowerCase().includes('subtask') ||
    field.name === 'Parent for' ||
    field.name === 'Subtask of'
  ).map(field => field.name);
  
  const dependencyFields = customFields.filter(field => 
    field.name.toLowerCase().includes('depend') ||
    field.name === 'Depends on'
  ).map(field => field.name);
  
  const estimationFields = customFields.filter(field => 
    field.name.toLowerCase().includes('estimat') ||
    field.name.toLowerCase().includes('effort') ||
    field.name === 'Story Points' ||
    field.name === 'Original estimation'
  ).map(field => field.name);
  
  // A project is considered Agile-enabled if it has:
  // 1. Agile issue types (Epic, Story, or User Story)
  // 2. Estimation fields OR parent-child fields OR agile boards
  const isAgileEnabled = hasAgileTypes && (hasEstimationFields || parentChildFields.length > 0 || agileBoards.length > 0);
  
  // Generate recommendations if not fully Agile-enabled
  const recommendations: string[] = [];
  if (!hasAgileTypes) {
    recommendations.push("Add Epic and Story issue types for full Agile support");
  }
  if (!hasEstimationFields) {
    recommendations.push("Add estimation fields (e.g., 'Story Points', 'Original estimation') for sprint planning");
  }
  // Note: Parent-child relationships now use YouTrack's built-in Subtask link type via commands API
  // No custom fields needed for hierarchy creation
  if (dependencyFields.length === 0) {
    recommendations.push("Add dependency fields (e.g., 'Depends on') for task relationships");
  }
  if (agileBoards.length === 0) {
    recommendations.push("Create an Agile board for visual project management");
  }
  
  return {
    projectKey,
    isAgileEnabled,
    availableIssueTypes,
    customFields: {
      parentChild: parentChildFields,
      dependencies: dependencyFields,
      estimation: estimationFields
    },
    workflows: {
      states: workflowStates.map(state => state.name),
      transitions: {} // TODO: Implement transition mapping if needed
    },
    agileBoards: agileBoards.map(board => ({
      id: board.id,
      name: board.name,
      type: board.name.toLowerCase().includes('kanban') ? 'kanban' : 'scrum',
      url: `${process.env.YT_BASE}/agiles/${board.id}`
    })),
    recommendations: recommendations.length > 0 ? recommendations : undefined
  };
}

// Get available issue types for a project
async function getProjectIssueTypes(projectId: string): Promise<any[]> {
  try {
    // Get project custom fields to find the Type field
    const customFields = await client().request(
      `/api/admin/projects/${projectId}/customFields?fields=id,field(name,fieldType(valueType)),bundle(values(name))`
    );
    
    // Find the Type field
    const typeField = customFields.find((cf: any) => 
      cf.field?.name === 'Type' && cf.field?.fieldType?.valueType === 'enum'
    );
    
    if (typeField && typeField.bundle?.values) {
      return typeField.bundle.values.map((value: any) => ({ name: value.name }));
    }
    
    // Fallback: try to get from enum bundles
    const enumBundles = await client().request(
      '/api/admin/customFieldSettings/bundles/enum?fields=name,id,values(name)'
    );
    
    // Look for a bundle that contains typical issue types
    const typesBundle = enumBundles.find((bundle: any) => 
      bundle.name.toLowerCase().includes('type') && 
      bundle.values?.some((v: any) => ['Task', 'Bug', 'Epic'].includes(v.name))
    );
    
    if (typesBundle?.values) {
      return typesBundle.values.map((value: any) => ({ name: value.name }));
    }
    
    return [{ name: 'Task' }]; // Default fallback
  } catch (error) {
    logger.warn('Failed to get issue types for project', {
      projectId,
      error: error instanceof Error ? error.message : String(error)
    });
    return [{ name: 'Task' }]; // Default fallback
  }
}

// Get custom fields for a project
async function getProjectCustomFields(projectId: string): Promise<any[]> {
  try {
    // Try different API endpoints for custom fields
    const endpoints = [
      `/api/admin/projects/${projectId}/customFields?fields=field(name,fieldType(valueType))`,
      `/api/projects/${projectId}?fields=customFields(field(name,fieldType(valueType)))`,
      `/api/admin/projects/${projectId}/fields?fields=name,fieldType(valueType)`
    ];
    
    for (const endpoint of endpoints) {
      try {
        const result = await client().request(endpoint);
        if (result && Array.isArray(result)) {
          return result.map((cf: any) => ({ 
            name: cf.field?.name || cf.name, 
            type: cf.field?.fieldType?.valueType || cf.fieldType?.valueType 
          }));
        } else if (result && result.customFields) {
          return result.customFields.map((cf: any) => ({ 
            name: cf.field?.name || cf.name, 
            type: cf.field?.fieldType?.valueType || cf.fieldType?.valueType 
          }));
        }
      } catch (endpointError) {
        // Try next endpoint
        continue;
      }
    }
    
    return [];
  } catch (error) {
    logger.warn('Failed to get custom fields for project', {
      projectId,
      error: error instanceof Error ? error.message : String(error)
    });
    return [];
  }
}

// Get workflow states for a project
async function getProjectWorkflowStates(projectId: string): Promise<any[]> {
  try {
    // Get the project's workflow
    const project = await client().request(`/api/admin/projects/${projectId}?fields=template(workflow(stateMachine(states(name))))`);
    const states = project.template?.workflow?.stateMachine?.states || [];
    return states;
  } catch (error) {
    logger.warn('Failed to get workflow states for project', {
      projectId,
      error: error instanceof Error ? error.message : String(error)
    });
    return [{ name: 'Open' }, { name: 'In Progress' }, { name: 'Done' }]; // Default fallback
  }
}

// Get Agile boards for a project
async function getProjectAgileBoards(projectId: string): Promise<any[]> {
  try {
    const result = await client().request(
      `/api/agiles?fields=id,name,projects(shortName)&query=project:${projectId}`
    );
    return result.filter((board: any) => 
      board.projects?.some((p: any) => p.shortName === projectId)
    ) || [];
  } catch (error) {
    logger.warn('Failed to get Agile boards for project', {
      projectId,
      error: error instanceof Error ? error.message : String(error)
    });
    return [];
  }
}

// Apply Agile template (Scrum or Kanban) to a project
async function applyAgileTemplate(
  projectId: string, 
  template: 'scrum' | 'kanban', 
  createBoard: boolean = true
): Promise<ProjectCreationResult['agileConfiguration']> {
  
  logger.info('Applying Agile template to project', { projectId, template });
  
  const projectKey = await getProjectKey(projectId);
  
  try {
    // The template was already applied during project creation via query parameter
    // Now we need to assess what capabilities are actually available
    
    // Wait a moment for the template to be fully applied
    await new Promise(resolve => setTimeout(resolve, VALIDATION.TEMPLATE_APPLICATION_DELAY));
    
    const capabilities = await assessProjectCapabilities(projectKey);
    
    // Create Agile board if requested and template supports it
    let boardUrl: string | undefined;
    if (createBoard) {
      try {
        boardUrl = await createAgileBoard(projectId, template);
      } catch (error) {
        logger.warn('Failed to create Agile board for project', {
          projectId,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
    
    return {
      isAgileEnabled: capabilities.isAgileEnabled,
      availableIssueTypes: capabilities.availableIssueTypes,
      hasParentChildFields: capabilities.customFields.parentChild.length > 0,
      hasDependencyFields: capabilities.customFields.dependencies.length > 0,
      boardUrl: boardUrl || (capabilities.agileBoards.length > 0 ? capabilities.agileBoards[0].url : undefined)
    };
    
  } catch (error) {
    logger.warn('Could not assess project capabilities', {
      projectId,
      error: error instanceof Error ? error.message : String(error)
    });
    
    // Return minimal configuration
    return {
      isAgileEnabled: false,
      availableIssueTypes: ['Task'], // Default YouTrack issue type
      hasParentChildFields: false,
      hasDependencyFields: false,
      boardUrl: undefined
    };
  }
}

// Helper function to get project key from ID
async function getProjectKey(projectId: string): Promise<string> {
  const project = await client().request(`/api/admin/projects/${projectId}?fields=shortName`);
  return project.shortName;
}

// Add Agile issue types to project
async function addAgileIssueTypes(projectId: string): Promise<void> {
  const agileTypes = ['Epic', 'Story', 'Task', 'Bug'];
  
  for (const typeName of agileTypes) {
    try {
      // Check if type already exists
      const existingTypes = await getProjectIssueTypes(projectId);
      if (existingTypes.some(type => type.name === typeName)) {
        continue; // Type already exists
      }
      
      // Add the issue type to the project
      await client().request(`/api/admin/projects/${projectId}/issueTypes`, {
        method: 'POST',
        body: {
          name: typeName,
          $type: 'IssueType'
        }
      });
      
      // Invalidate custom fields cache after adding issue type
      invalidateProjectCustomFieldsCache(projectId);
    } catch (error) {
      logger.warn('Failed to add issue type to project', {
        typeName,
        projectId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
}

// Add parent-child relationship fields
async function addParentChildFields(projectId: string): Promise<void> {
  const parentChildFields = [
    { name: 'Subtask of', type: 'issue[1]' },
    { name: 'Parent for', type: 'issue[*]' }
  ];
  
  for (const field of parentChildFields) {
    try {
      await client().request(`/api/admin/projects/${projectId}/customFields`, {
        method: 'POST',
        body: {
          field: {
            name: field.name,
            fieldType: {
              valueType: field.type,
              $type: 'CustomFieldType'
            },
            $type: 'CustomField'
          },
          $type: 'ProjectCustomField'
        }
      });
      
      // Invalidate custom fields cache after adding field
      invalidateProjectCustomFieldsCache(projectId);
    } catch (error) {
      logger.warn('Failed to add parent-child field to project', {
        fieldName: field.name,
        projectId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
}

// Add dependency fields
async function addDependencyFields(projectId: string): Promise<void> {
  try {
    await client().request(`/api/admin/projects/${projectId}/customFields`, {
      method: 'POST',
      body: {
        field: {
          name: 'Depends on',
          fieldType: {
            valueType: 'issue[*]',
            $type: 'CustomFieldType'
          },
          $type: 'CustomField'
        },
        $type: 'ProjectCustomField'
      }
    });
    
    // Invalidate custom fields cache after adding field
    invalidateProjectCustomFieldsCache(projectId);
  } catch (error) {
    logger.warn('Failed to add dependency field to project', {
      projectId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

// Create Agile board for the project
async function createAgileBoard(projectId: string, template: 'scrum' | 'kanban'): Promise<string> {
  try {
    const projectKey = await getProjectKey(projectId);
    const boardName = `${projectKey} ${template.charAt(0).toUpperCase() + template.slice(1)} Board`;
    
    const boardData = {
      name: boardName,
      projects: [{ shortName: projectKey }]
    };
    
    // Use template parameter in the API call
    const createdBoard = await client().request(`/api/agiles?template=${template}&fields=id,name`, {
      method: 'POST',
      body: boardData
    });
    
    return `${process.env.YT_BASE}/agiles/${createdBoard.id}`;
  } catch (error) {
    logger.warn('Failed to create Agile board for project', {
      projectId,
      error: error instanceof Error ? error.message : String(error)
    });
    throw error;
  }
}

// Set project workflow (placeholder for future implementation)
async function setProjectWorkflow(projectId: string, workflowName: string): Promise<void> {
  // This would configure the project's workflow
  // For now, we'll just log that a workflow was requested
  logger.info('Workflow requested for project (not yet implemented)', {
    workflowName,
    projectId
  });
}