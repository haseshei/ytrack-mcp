// Bulk operations for YouTrack issues and task hierarchies
// This module provides shared logic for bulk issue creation and hierarchy management
// Used by: createIssuesWithHierarchy, bulkCreateIssues

import { getYouTrackClient } from "./client.js";
import { createIssue } from "./issues.js";
import { createLink } from "./issue-links.js";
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

// Common issue specification interface (can be reused by other tools)
export interface IssueCreationSpec {
  summary: string;
  description?: string;
  type: string;
  priority?: string;
  estimate?: number;
  assignee?: string;
  tags?: string[];
}

// Result of creating a single issue
export interface CreatedIssueInfo {
  id: string;
  idReadable: string;
  summary: string;
  url: string;
  actualType: string;
}

// Result of attempting to create an issue
export interface IssueCreationAttempt {
  success: boolean;
  issue?: CreatedIssueInfo;
  error?: {
    summary: string;
    message: string;
    index: number;
  };
}

// Configuration issues tracking
export interface ConfigurationIssues {
  missingIssueTypes: string[];
  missingFields: string[];
  fallbacksApplied: Array<{
    requested: string;
    actual: string;
    reason: string;
  }>;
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

/**
 * Creates a single issue with smart type mapping and field handling
 * This is a reusable function that can be used by multiple tools
 * 
 * @param projectKey - Project key (e.g., "TH")
 * @param issueSpec - Issue specification with summary, description, type, etc.
 * @param projectCapabilities - Project capabilities for type mapping
 * @param configurationIssues - Object to track configuration issues (modified in place)
 * @returns Created issue information
 */
export async function createIssueWithTypeMapping(
  projectKey: string,
  issueSpec: IssueCreationSpec,
  projectCapabilities: ProjectCapabilities,
  configurationIssues: ConfigurationIssues
): Promise<CreatedIssueInfo> {
  // Determine actual issue type to use (with smart mapping)
  let actualType = issueSpec.type;
  if (!projectCapabilities.availableIssueTypes.includes(issueSpec.type)) {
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
    
    const alternativeType = typeVariations[issueSpec.type];
    if (alternativeType && projectCapabilities.availableIssueTypes.includes(alternativeType)) {
      actualType = alternativeType;
      configurationIssues.fallbacksApplied.push({
        requested: issueSpec.type,
        actual: actualType,
        reason: `Mapped '${issueSpec.type}' to '${actualType}' (available in project)`
      });
    } else {
      // Type not available, apply fallback
      actualType = 'Task'; // Default fallback
      configurationIssues.fallbacksApplied.push({
        requested: issueSpec.type,
        actual: actualType,
        reason: `Issue type '${issueSpec.type}' not available in project. Available types: ${projectCapabilities.availableIssueTypes.join(', ')}`
      });
      
      if (!configurationIssues.missingIssueTypes.includes(issueSpec.type)) {
        configurationIssues.missingIssueTypes.push(issueSpec.type);
      }
    }
  }
  
  // Prepare issue fields
  const fields: Record<string, any> = {};
  
  if (actualType) fields.Type = { name: actualType, $type: "EnumBundleElement" };
  if (issueSpec.priority) fields.Priority = { name: issueSpec.priority, $type: "EnumBundleElement" };
  
  // Handle estimation fields dynamically
  if (issueSpec.estimate && projectCapabilities.customFields.estimation.length > 0) {
    const estimationField = projectCapabilities.customFields.estimation[0];
    fields[estimationField] = issueSpec.estimate;
  }
  
  // Set assignee if specified
  if (issueSpec.assignee) {
    fields.Assignee = { login: issueSpec.assignee };
  }
  
  // Add tags if specified
  if (issueSpec.tags && issueSpec.tags.length > 0) {
    fields.Tags = issueSpec.tags.map(tag => ({ name: tag }));
  }

  // Create the issue
  const createdIssue = await createIssue(projectKey, issueSpec.summary, issueSpec.description, fields);
  
  return {
    id: createdIssue.id,
    idReadable: createdIssue.idReadable,
    summary: issueSpec.summary,
    url: `${process.env.YT_BASE}/issue/${createdIssue.idReadable}`,
    actualType: actualType
  };
}



