// Bulk operations for YouTrack issues and task hierarchies

import { getYouTrackClient } from "./client.js";
import { createIssue } from "./issues.js";
import { MCPError, ErrorType } from "../error-handling.js";

const client = () => getYouTrackClient();

// Task hierarchy item interface
export interface TaskHierarchyItem {
  summary: string;                 // Task title
  description?: string;            // Detailed description
  type: string;                    // Issue type (flexible to support different YouTrack configurations)
  priority?: 'Show-stopper' | 'Critical' | 'Major' | 'Normal'; // Priority level
  estimate?: number;               // Time estimate in hours
  parent?: string;                 // Parent task reference
  dependencies?: string[];         // Dependent task references
  assignee?: string;               // Assignee login
  tags?: string[];                 // Task tags
}

// Bulk task creation result
export interface BulkTaskCreationResult {
  created: Array<{
    id: string;                    // Created task ID
    idReadable: string;            // Human-readable ID (e.g., TH-123)
    summary: string;               // Task summary
    url: string;                   // Direct task URL
    actualType: string;            // Actual issue type created (may differ from requested)
    parent?: string;               // Parent task ID if applicable
  }>;
  failed: Array<{
    summary: string;               // Failed task summary
    error: string;                 // Error message
    index: number;                 // Original index in tasks array
  }>;
  hierarchy: Record<string, string[]>; // Parent-child relationships (parentId -> childIds[])
  dependencies: Array<{
    from: string;                  // Dependent task ID
    to: string;                    // Dependency task ID
    status: 'created' | 'failed';  // Link creation status
    error?: string;                // Error if failed
  }>;
  configurationIssues: {
    missingIssueTypes: string[];   // Requested types not available in project
    missingFields: string[];       // Required fields not configured
    fallbacksApplied: Array<{      // Types that were converted to fallbacks
      requested: string;
      actual: string;
      reason: string;
    }>;
  };
  projectCapabilities: any;        // Project configuration details
  summary: {
    totalTasks: number;            // Total tasks requested
    successfulTasks: number;       // Successfully created tasks
    failedTasks: number;           // Failed task creations
    hierarchyLinks: number;        // Parent-child links created
    dependencyLinks: number;       // Dependency links created
  };
}

// Create a structured task hierarchy with parent-child relationships
export async function createTaskHierarchy(
  projectKey: string,
  tasks: TaskHierarchyItem[],
  defaultAssignee?: string
): Promise<BulkTaskCreationResult> {
  
  // Validate project exists and assess capabilities
  let projectCapabilities;
  try {
    const { getProject, assessProjectCapabilities } = await import("./projects.js");
    await getProject(projectKey);
    projectCapabilities = await assessProjectCapabilities(projectKey);
  } catch (error) {
    throw new MCPError(
      `Project '${projectKey}' not found or inaccessible`,
      ErrorType.PARAMETER_ERROR,
      {
        code: "PROJECT_NOT_FOUND",
        details: {
          projectKey,
          originalError: error instanceof Error ? error.message : String(error)
        },
        suggestions: [
          "Check if the project key is correct",
          "Verify the project exists using manageProjects with action 'list'",
          "Ensure you have access to the project"
        ]
      }
    );
  }

  // Validate task hierarchy for cycles and invalid references
  validateTaskHierarchy(tasks, projectCapabilities);

  const result: BulkTaskCreationResult = {
    created: [],
    failed: [],
    hierarchy: {},
    dependencies: [],
    configurationIssues: {
      missingIssueTypes: [],
      missingFields: [],
      fallbacksApplied: []
    },
    projectCapabilities,
    summary: {
      totalTasks: tasks.length,
      successfulTasks: 0,
      failedTasks: 0,
      hierarchyLinks: 0,
      dependencyLinks: 0
    }
  };

  // Map to track created tasks by their summary/reference
  const taskMap = new Map<string, string>(); // summary -> taskId
  const taskIndexMap = new Map<number, string>(); // index -> taskId

  // Phase 1: Create all tasks (without parent relationships)
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    
    try {
      // Determine actual issue type to use (with smart mapping)
      let actualType = task.type;
      if (!projectCapabilities.availableIssueTypes.includes(task.type)) {
        // Check for common type variations
        const typeVariations: Record<string, string> = {
          'Story': 'User Story',
          'User Story': 'Story',
          'Feature': 'Epic',
          'Epic': 'Feature'
        };
        
        const alternativeType = typeVariations[task.type];
        if (alternativeType && projectCapabilities.availableIssueTypes.includes(alternativeType)) {
          actualType = alternativeType;
          result.configurationIssues.fallbacksApplied.push({
            requested: task.type,
            actual: actualType,
            reason: `Mapped '${task.type}' to '${actualType}' (available in project)`
          });
        } else {
          // Type not available, apply fallback
          actualType = 'Task'; // Default fallback
          result.configurationIssues.fallbacksApplied.push({
            requested: task.type,
            actual: actualType,
            reason: `Issue type '${task.type}' not available in project. Available types: ${projectCapabilities.availableIssueTypes.join(', ')}`
          });
          
          if (!result.configurationIssues.missingIssueTypes.includes(task.type)) {
            result.configurationIssues.missingIssueTypes.push(task.type);
          }
        }
      }
      
      // Prepare task fields
      const fields: Record<string, any> = {};
      
      if (actualType) fields.Type = { name: actualType, $type: "EnumBundleElement" };
      if (task.priority) fields.Priority = { name: task.priority, $type: "EnumBundleElement" };
      
      // Handle estimation fields dynamically
      if (task.estimate && projectCapabilities.customFields.estimation.length > 0) {
        const estimationField = projectCapabilities.customFields.estimation[0];
        fields[estimationField] = task.estimate;
      }
      
      // Set assignee (task-specific or default)
      const assignee = task.assignee || defaultAssignee;
      if (assignee) fields.Assignee = { login: assignee };
      
      // Add tags if specified
      if (task.tags && task.tags.length > 0) {
        fields.Tags = task.tags.map(tag => ({ name: tag }));
      }

      // Create the issue (without parent relationship first)
      const createdIssue = await createIssue(projectKey, task.summary, task.description, fields);
      
      // Track the created task
      taskMap.set(task.summary, createdIssue.id);
      taskMap.set(i.toString(), createdIssue.id); // Also allow index-based references
      taskIndexMap.set(i, createdIssue.id);
      
      result.created.push({
        id: createdIssue.id,
        idReadable: createdIssue.idReadable,
        summary: task.summary,
        url: `${process.env.YT_BASE}/issue/${createdIssue.idReadable}`,
        actualType: actualType
      });
      
      result.summary.successfulTasks++;
      
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      result.failed.push({
        summary: task.summary,
        error: errorMessage,
        index: i
      });
      result.summary.failedTasks++;
    }
  }

  // Phase 2: Establish parent-child relationships
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    
    if (!task.parent) continue;
    
    const childId = taskIndexMap.get(i);
    if (!childId) continue; // Task creation failed
    
    // Find parent task ID
    const parentId = taskMap.get(task.parent) || taskMap.get(task.parent.toString());
    if (!parentId) {
      // Parent not found - this was validated earlier, but handle gracefully
      continue;
    }
    
    try {
      // Use YouTrack's commands API to create subtask relationships
      let linkSuccess = false;
      
      try {
        // Get the parent issue's readable ID for the command
        const parentIssue = result.created.find(t => t.id === parentId);
        const childIssue = result.created.find(t => t.id === childId);
        
        if (parentIssue && childIssue) {
          // Use commands API to create subtask relationship
          await client().request('/api/commands', {
            method: 'POST',
            body: {
              query: `subtask of ${parentIssue.idReadable}`,
              issues: [{ idReadable: childIssue.idReadable }]
            }
          });
          linkSuccess = true;
          console.log(`✅ Created subtask link: ${childIssue.idReadable} is subtask of ${parentIssue.idReadable}`);
        }
      } catch (linkError) {
        console.warn(`Failed to create subtask link: ${linkError instanceof Error ? linkError.message : String(linkError)}`);
        
        // Fallback: Try using issue links API (older method)
        try {
          await client().request(`/api/issues/${encodeURIComponent(parentId)}/links`, {
            method: 'POST',
            body: {
              linkType: { name: 'Subtask' },
              issues: [{ id: childId }]
            }
          });
          linkSuccess = true;
          console.log(`✅ Created subtask link via links API: ${childId} is subtask of ${parentId}`);
        } catch (fallbackError) {
          console.warn(`Fallback link creation also failed: ${fallbackError instanceof Error ? fallbackError.message : String(fallbackError)}`);
        }
      }
      
      if (!linkSuccess) {
        // Track that we couldn't create the relationship
        if (!result.configurationIssues.missingFields.includes('parent-child relationships')) {
          result.configurationIssues.missingFields.push('parent-child relationships');
        }
        console.warn(`Could not establish parent-child relationship between ${childId} and ${parentId}`);
      }
      
      // Track hierarchy relationship
      if (!result.hierarchy[parentId]) {
        result.hierarchy[parentId] = [];
      }
      result.hierarchy[parentId].push(childId);
      result.summary.hierarchyLinks++;
      
      // Update the created task record with parent info
      const createdTask = result.created.find(t => t.id === childId);
      if (createdTask) {
        createdTask.parent = parentId;
      }
      
    } catch (error) {
      // Log hierarchy link failure but don't fail the entire operation
      console.warn(`Failed to link ${childId} to parent ${parentId}:`, error);
    }
  }

  // Phase 3: Establish dependencies
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    
    if (!task.dependencies || task.dependencies.length === 0) continue;
    
    const dependentTaskId = taskIndexMap.get(i);
    if (!dependentTaskId) continue; // Task creation failed
    
    for (const depRef of task.dependencies) {
      const dependencyTaskId = taskMap.get(depRef) || taskMap.get(depRef.toString());
      if (!dependencyTaskId) continue; // Dependency not found
      
      try {
        // Use project-specific dependency fields
        const availableDependencyFields = projectCapabilities.customFields.dependencies;
        let dependencySuccess = false;
        
        if (availableDependencyFields.length === 0) {
          // No dependency fields configured
          if (!result.configurationIssues.missingFields.includes('dependency relationships')) {
            result.configurationIssues.missingFields.push('dependency relationships');
          }
          result.dependencies.push({
            from: dependentTaskId,
            to: dependencyTaskId,
            status: 'failed',
            error: 'No dependency fields configured in project'
          });
        } else {
          // Try available dependency fields
          for (const fieldName of availableDependencyFields) {
            try {
              await client().request(`/api/issues/${encodeURIComponent(dependentTaskId)}`, {
                method: 'POST',
                body: {
                  customFields: [{
                    name: fieldName,
                    value: [{ id: dependencyTaskId, $type: 'Issue' }],
                    $type: 'MultiIssueCustomField'
                  }]
                }
              });
              dependencySuccess = true;
              break;
            } catch (error) {
              // Try next field name
              continue;
            }
          }
          
          if (dependencySuccess) {
            result.dependencies.push({
              from: dependentTaskId,
              to: dependencyTaskId,
              status: 'created'
            });
            result.summary.dependencyLinks++;
          } else {
            result.dependencies.push({
              from: dependentTaskId,
              to: dependencyTaskId,
              status: 'failed',
              error: `Failed to create dependency using available fields: ${availableDependencyFields.join(', ')}`
            });
          }
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        result.dependencies.push({
          from: dependentTaskId,
          to: dependencyTaskId,
          status: 'failed',
          error: errorMessage
        });
      }
    }
  }

  return result;
}

// Validate task hierarchy for cycles and invalid references
function validateTaskHierarchy(tasks: TaskHierarchyItem[], projectCapabilities: any): void {
  const taskRefs = new Set<string>();
  const parentRefs = new Set<string>();
  
  // Collect all task references (summaries and indices)
  tasks.forEach((task, index) => {
    taskRefs.add(task.summary);
    taskRefs.add(index.toString());
  });
  
  // Validate parent references
  tasks.forEach((task, index) => {
    if (task.parent) {
      if (!taskRefs.has(task.parent)) {
        throw new MCPError(
          `Invalid parent reference '${task.parent}' in task '${task.summary}'. Parent must reference another task in the hierarchy.`,
          ErrorType.VALIDATION_ERROR,
          {
            code: "INVALID_PARENT_REFERENCE",
            details: {
              taskIndex: index,
              taskSummary: task.summary,
              invalidParent: task.parent,
              availableReferences: Array.from(taskRefs)
            },
            suggestions: [
              "Use the exact summary of another task as parent reference",
              "Use the zero-based index (0, 1, 2, etc.) of another task",
              "Ensure the parent task is defined in the tasks array"
            ]
          }
        );
      }
      parentRefs.add(task.parent);
    }
    
    // Validate dependency references
    if (task.dependencies) {
      for (const dep of task.dependencies) {
        if (!taskRefs.has(dep)) {
          throw new MCPError(
            `Invalid dependency reference '${dep}' in task '${task.summary}'. Dependency must reference another task in the hierarchy.`,
            ErrorType.VALIDATION_ERROR,
            {
              code: "INVALID_DEPENDENCY_REFERENCE",
              details: {
                taskIndex: index,
                taskSummary: task.summary,
                invalidDependency: dep,
                availableReferences: Array.from(taskRefs)
              },
              suggestions: [
                "Use the exact summary of another task as dependency reference",
                "Use the zero-based index (0, 1, 2, etc.) of another task",
                "Ensure the dependency task is defined in the tasks array"
              ]
            }
          );
        }
      }
    }
  });
  
  // Check for potential cycles (basic check - parent can't be child)
  tasks.forEach((task, index) => {
    if (task.parent === task.summary || task.parent === index.toString()) {
      throw new MCPError(
        `Task '${task.summary}' cannot be its own parent`,
        ErrorType.VALIDATION_ERROR,
        {
          code: "CIRCULAR_PARENT_REFERENCE",
          details: {
            taskIndex: index,
            taskSummary: task.summary
          },
          suggestions: [
            "Remove the self-referencing parent",
            "Use a different task as parent"
          ]
        }
      );
    }
    
    if (task.dependencies?.includes(task.summary) || task.dependencies?.includes(index.toString())) {
      throw new MCPError(
        `Task '${task.summary}' cannot depend on itself`,
        ErrorType.VALIDATION_ERROR,
        {
          code: "CIRCULAR_DEPENDENCY_REFERENCE",
          details: {
            taskIndex: index,
            taskSummary: task.summary
          },
          suggestions: [
            "Remove the self-referencing dependency",
            "Use different tasks as dependencies"
          ]
        }
      );
    }
  });
  
  // Validate task types against project capabilities
  const availableTypes = projectCapabilities.availableIssueTypes;
  tasks.forEach((task, index) => {
    if (!availableTypes.includes(task.type)) {
      // Check if it's a common variation (e.g., "Story" vs "User Story")
      const typeVariations: Record<string, string[]> = {
        'Story': ['User Story'],
        'User Story': ['Story'],
        'Feature': ['Epic'],
        'Epic': ['Feature']
      };
      
      const variations = typeVariations[task.type] || [];
      const matchingType = variations.find((variation: string) => availableTypes.includes(variation));
      
      if (!matchingType) {
        throw new MCPError(
          `Invalid task type '${task.type}' in task '${task.summary}'`,
          ErrorType.VALIDATION_ERROR,
          {
            code: "INVALID_TASK_TYPE",
            details: {
              taskIndex: index,
              taskSummary: task.summary,
              invalidType: task.type,
              availableTypes
            },
            suggestions: [
              `Use one of the available task types: ${availableTypes.join(', ')}`,
              "Check project capabilities using manageProjects with assessCapabilities action"
            ]
          }
        );
      }
    }
  });
  
  // Validate priorities if specified
  const validPriorities = ['Show-stopper', 'Critical', 'Major', 'Normal'];
  tasks.forEach((task, index) => {
    if (task.priority && !validPriorities.includes(task.priority)) {
      throw new MCPError(
        `Invalid priority '${task.priority}' in task '${task.summary}'`,
        ErrorType.VALIDATION_ERROR,
        {
          code: "INVALID_TASK_PRIORITY",
          details: {
            taskIndex: index,
            taskSummary: task.summary,
            invalidPriority: task.priority,
            validPriorities
          },
          suggestions: [
            "Use one of the valid priorities: Show-stopper, Critical, Major, Normal",
            "Omit priority to use default"
          ]
        }
      );
    }
  });
}