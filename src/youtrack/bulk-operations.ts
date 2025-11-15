// Bulk operations for YouTrack issues and task hierarchies

import { getYouTrackClient } from "./client.js";
import { createIssue } from "./issues.js";
import { MCPError, ErrorType } from "../error-handling.js";
import {
  validateTaskHierarchy as validateTaskHierarchyExtracted,
  throwIfInvalid,
  type ProjectCapabilities,
} from "./validation/hierarchy-validation.js";
import { createLogger, LogLevel } from "../logging/logger.js";

const client = () => getYouTrackClient();
const logger = createLogger('BulkOperations', LogLevel.INFO);

// Task hierarchy item interface
export interface TaskHierarchyItem {
  summary: string;                 // Task TITLE/HEADLINE (YouTrack calls this 'summary')
  description?: string;            // Detailed BODY TEXT (separate from the title)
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
  let projectCapabilities: ProjectCapabilities;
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

  // Validate task hierarchy for cycles and invalid references using extracted validation
  const validationResult = validateTaskHierarchyExtracted(tasks, projectCapabilities);
  throwIfInvalid(validationResult);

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
        // Maps requested types to their common variations in YouTrack
        const typeVariations: Record<string, string> = {
          'Story': 'User Story',
          'User Story': 'Story',
          'Feature': 'Epic',
          'Epic': 'Feature',
          'task': 'Task',  // Handle lowercase variations
          'bug': 'Bug',
          'epic': 'Epic',
          'story': 'Story'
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
          logger.info('Created subtask link', { 
            child: childIssue.idReadable, 
            parent: parentIssue.idReadable 
          });
        }
      } catch (linkError) {
        logger.warn('Failed to create subtask link', {
          error: linkError instanceof Error ? linkError.message : String(linkError)
        });
        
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
          logger.info('Created subtask link via links API', { child: childId, parent: parentId });
        } catch (fallbackError) {
          logger.warn('Fallback link creation also failed', {
            error: fallbackError instanceof Error ? fallbackError.message : String(fallbackError)
          });
        }
      }
      
      if (!linkSuccess) {
        // Track that we couldn't create the relationship
        if (!result.configurationIssues.missingFields.includes('parent-child relationships')) {
          result.configurationIssues.missingFields.push('parent-child relationships');
        }
        logger.warn('Could not establish parent-child relationship', { child: childId, parent: parentId });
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
      logger.warn('Failed to link child to parent', {
        child: childId,
        parent: parentId,
        error: error instanceof Error ? error.message : String(error)
      });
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

