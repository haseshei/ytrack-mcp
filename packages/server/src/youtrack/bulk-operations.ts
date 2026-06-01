// Bulk operations for YouTrack issues and task hierarchies
// This module provides shared logic for bulk issue creation and hierarchy management
// Used by: createIssuesWithHierarchy, bulkCreateIssues
// NOTE: This module is re-exported via src/youtrack/index.ts but is not directly imported
// by any tool file — it may be orphaned and is retained here for reference.

import { createLogger, LogLevel } from "../logging/logger.js";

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

