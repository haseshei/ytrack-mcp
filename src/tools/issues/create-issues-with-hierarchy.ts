/**
 * Create issues with hierarchy tool - creates multiple issues with parent-child relationships
 * 
 * This tool is specifically for creating issues WITH parent-child (subtask) relationships.
 * For unrelated issues with NO hierarchy, use bulkCreateIssues instead.
 */

import { registerTool } from "../registry.js";
import { createIssue } from "../../youtrack/issues.js";
import { createLink } from "../../youtrack/issue-links.js";
import {
  validateProjectKey,
  validateIssueSummary,
  validateIssueDescription,
  validateIssueTags,
} from "../validation/issue-validation.js";
import { VALIDATION } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { createLogger, LogLevel } from "../../logging/logger.js";

const logger = createLogger('CreateIssuesWithHierarchy', LogLevel.INFO);

interface HierarchyIssueSpec {
  summary: string;
  description?: string;
  type?: string;
  priority?: string;
  estimate?: number;
  assignee?: string;
  tags?: string[];
  parent?: string;
}

interface CreateIssuesWithHierarchyInput {
  project: string;
  issues: HierarchyIssueSpec[];
  defaultAssignee?: string;
}

interface CreatedIssueWithParent {
  id: string;
  idReadable: string;
  summary: string;
  url: string;
  parent?: string;
}

interface LinkResult {
  from: string;
  to: string;
  status: 'created' | 'failed';
  error?: string;
}

interface CreateHierarchyResult {
  created: CreatedIssueWithParent[];
  failed: Array<{
    summary: string;
    error: string;
    index: number;
  }>;
  hierarchy: Record<string, string[]>;
  links: LinkResult[];
  summary: {
    totalIssues: number;
    successfulIssues: number;
    failedIssues: number;
    hierarchyLinks: number;
  };
}

registerTool(
  "createIssuesWithHierarchy",
  "Creates multiple YouTrack issues with parent-child (subtask) relationships in a single operation. " +
  "Use this when you need to create structured work with hierarchy where AT LEAST ONE issue has a parent. " +
  "Examples: an Epic with child Tasks, a Feature with subtasks, or a Bug with investigation subtasks. " +
  "Issues can reference their parent by array index (0, 1, 2, etc.) or by exact summary text. " +
  "The tool creates all issues first, then establishes the subtask links. " +
  "IMPORTANT: This tool requires at least one parent-child relationship - if you're creating unrelated issues with no hierarchy, use bulkCreateIssues instead. " +
  "The 'summary' parameter is the issue TITLE (the short headline), and 'description' is the detailed body text.",
  "issues",
  {
    project: {
      type: "string",
      description: "Project key - uppercase letters and numbers only (e.g., 'TH', 'PROJ', 'DEV123')",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: true,
    },
    issues: {
      type: "array",
      description: "Array of issue specifications with optional parent references. Each issue can specify a parent using array index (e.g., '0', '1') or exact summary text.",
      required: true,
      items: {
        type: "object",
        properties: {
          summary: {
            type: "string",
            description: "The issue TITLE/HEADLINE - this is what appears in issue lists (e.g., 'Fix login bug', 'Implement user authentication')",
            minLength: VALIDATION.MIN_SUMMARY_LENGTH,
            maxLength: VALIDATION.MAX_SUMMARY_LENGTH,
            required: true,
          },
          description: {
            type: "string",
            description: "The detailed BODY TEXT of the issue - full explanation, steps to reproduce, acceptance criteria, etc.",
            maxLength: VALIDATION.MAX_DESCRIPTION_LENGTH,
            required: false,
          },
          type: {
            type: "string",
            description: "Issue type (e.g., 'Task', 'Bug', 'Epic', 'User Story'). If not specified or unavailable, project default will be used.",
            required: false,
          },
          priority: {
            type: "string",
            description: "Issue priority level",
            enum: ["Show-stopper", "Critical", "Major", "Normal"],
            required: false,
          },
          estimate: {
            type: "number",
            description: "Time estimate in hours (e.g., 2.5 for 2.5 hours)",
            minimum: 0,
            required: false,
          },
          assignee: {
            type: "string",
            description: "Assignee login name (e.g., 'john.doe'). Overrides defaultAssignee if specified.",
            required: false,
          },
          tags: {
            type: "array",
            description: "Array of tag names to apply to the issue (e.g., ['frontend', 'urgent'])",
            items: { type: "string" },
            required: false,
          },
          parent: {
            type: "string",
            description: "Parent issue reference - use array index (e.g., '0' for first issue, '1' for second) or exact summary text. Leave empty for top-level issues.",
            required: false,
          },
        },
        required: ["summary"],
      },
    },
    defaultAssignee: {
      type: "string",
      description: "Default assignee login name to apply to all issues unless overridden per issue (e.g., 'john.doe'). Use getCurrentUser to find your own login.",
      required: false,
    },
  },
  async ({ project, issues, defaultAssignee }): Promise<CreateHierarchyResult> => {
    logger.info('Starting hierarchy issue creation', {
      project,
      issueCount: issues.length,
      hasDefaultAssignee: !!defaultAssignee
    });

    // Validate project key
    validateProjectKey(project);

    // Validate that issues array is not empty
    if (!Array.isArray(issues) || issues.length === 0) {
      throw new MCPError(
        "Issues array cannot be empty",
        ErrorType.PARAMETER_ERROR,
        {
          code: "EMPTY_ISSUES_ARRAY",
          details: { issues },
          suggestions: [
            "Provide at least one issue specification in the issues array",
            "Example: issues: [{ summary: 'Epic', type: 'Epic' }, { summary: 'Task', type: 'Task', parent: '0' }]"
          ]
        }
      );
    }

    // Validate that at least one issue has a parent reference
    const hasParentReferences = issues.some(issue => issue.parent !== undefined && issue.parent !== null && issue.parent !== '');
    if (!hasParentReferences) {
      throw new MCPError(
        "At least one issue must have a parent reference. For creating unrelated issues without hierarchy, use bulkCreateIssues instead.",
        ErrorType.PARAMETER_ERROR,
        {
          code: "NO_HIERARCHY_DETECTED",
          details: { issueCount: issues.length },
          suggestions: [
            "Add a 'parent' field to at least one issue (e.g., parent: '0' or parent: 'Epic Summary')",
            "If you don't need parent-child relationships, use bulkCreateIssues tool instead"
          ]
        }
      );
    }

    // Validate each issue specification
    issues.forEach((issue, index) => {
      try {
        validateIssueSummary(issue.summary);
        
        if (issue.description) {
          validateIssueDescription(issue.description);
        }
        
        if (issue.tags) {
          validateIssueTags(issue.tags);
        }
      } catch (error) {
        if (error instanceof MCPError) {
          throw new MCPError(
            `Validation failed for issue at index ${index}: ${error.message}`,
            error.type,
            {
              code: error.code,
              details: {
                ...error.details,
                index,
                issueSummary: issue.summary
              },
              suggestions: error.suggestions,
              toolName: error.toolName
            }
          );
        }
        throw error;
      }
    });

    // Detect circular references
    const circularCheck = detectCircularReferences(issues);
    if (circularCheck.hasCircular) {
      throw new MCPError(
        `Circular parent references detected: ${circularCheck.cycle.join(' -> ')}`,
        ErrorType.PARAMETER_ERROR,
        {
          code: "CIRCULAR_REFERENCE",
          details: { cycle: circularCheck.cycle },
          suggestions: [
            "Remove circular parent references from your issue hierarchy",
            "Ensure parent references form a valid tree structure"
          ]
        }
      );
    }

    // Phase 1: Create all issues
    logger.info('Phase 1: Creating all issues');
    const creationResults = await Promise.allSettled(
      issues.map(async (issue, index) => {
        const assignee = issue.assignee || defaultAssignee;

        const fields: Record<string, any> = {};

        if (issue.type) {
          fields.Type = { name: issue.type, $type: "EnumBundleElement" };
        }

        if (issue.priority) {
          fields.Priority = { name: issue.priority, $type: "EnumBundleElement" };
        }

        if (assignee) {
          fields.Assignee = { login: assignee, $type: "User" };
        }

        if (issue.estimate !== undefined) {
          fields.Estimation = { minutes: Math.round(issue.estimate * 60), $type: "PeriodIssueCustomField" };
        }

        if (issue.tags && issue.tags.length > 0) {
          fields.Tags = issue.tags.map((tag: string) => ({ name: tag }));
        }

        const createdIssue = await createIssue(
          project,
          issue.summary,
          issue.description,
          fields
        );

        return {
          index,
          issue: createdIssue,
          originalSummary: issue.summary,
          parentRef: issue.parent
        };
      })
    );

    // Separate successful and failed issue creations
    const created: CreatedIssueWithParent[] = [];
    const failed: Array<{ summary: string; error: string; index: number }> = [];
    const referenceMap = new Map<string, string>();

    creationResults.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        const { issue, originalSummary, parentRef } = result.value;
        
        created.push({
          id: issue.id,
          idReadable: issue.idReadable,
          summary: issue.summary,
          url: `${process.env.YT_BASE}/issue/${issue.idReadable}`,
          parent: parentRef
        });

        // Build reference map for parent resolution
        referenceMap.set(index.toString(), issue.idReadable);
        referenceMap.set(originalSummary, issue.idReadable);
        
        logger.debug('Issue created successfully', {
          index,
          issueId: issue.idReadable,
          summary: issue.summary
        });
      } else {
        const errorMessage = result.reason instanceof Error 
          ? result.reason.message 
          : String(result.reason);
        
        failed.push({
          summary: issues[index].summary,
          error: errorMessage,
          index
        });
        
        logger.warn('Issue creation failed', {
          index,
          summary: issues[index].summary,
          error: errorMessage
        });
      }
    });

    logger.info('Phase 1 completed', {
      successful: created.length,
      failed: failed.length
    });

    // Phase 2: Establish parent-child links
    logger.info('Phase 2: Creating subtask links');
    const links: LinkResult[] = [];
    const hierarchy: Record<string, string[]> = {};

    const linkPromises = created
      .filter(issue => issue.parent)
      .map(async (issue) => {
        const parentId = referenceMap.get(issue.parent!);
        
        if (!parentId) {
          return {
            from: issue.idReadable,
            to: issue.parent!,
            status: 'failed' as const,
            error: `Parent reference '${issue.parent}' not found`
          };
        }

        try {
          await createLink(issue.idReadable, parentId, 'Subtask', 'outward');
          
          // Build hierarchy map
          if (!hierarchy[parentId]) {
            hierarchy[parentId] = [];
          }
          hierarchy[parentId].push(issue.idReadable);
          
          logger.debug('Subtask link created', {
            child: issue.idReadable,
            parent: parentId
          });
          
          return {
            from: issue.idReadable,
            to: parentId,
            status: 'created' as const
          };
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          
          logger.warn('Subtask link creation failed', {
            child: issue.idReadable,
            parent: parentId,
            error: errorMessage
          });
          
          return {
            from: issue.idReadable,
            to: parentId,
            status: 'failed' as const,
            error: errorMessage
          };
        }
      });

    const linkResults = await Promise.all(linkPromises);
    links.push(...linkResults);

    const successfulLinks = links.filter(l => l.status === 'created').length;

    logger.info('Hierarchy creation completed', {
      project,
      totalIssues: issues.length,
      successfulIssues: created.length,
      failedIssues: failed.length,
      hierarchyLinks: successfulLinks
    });

    return {
      created,
      failed,
      hierarchy,
      links,
      summary: {
        totalIssues: issues.length,
        successfulIssues: created.length,
        failedIssues: failed.length,
        hierarchyLinks: successfulLinks
      }
    };
  },
  {
    title: "Create Issues With Hierarchy",
    annotations: { readOnlyHint: false },
  }
);

/**
 * Detects circular references in parent-child relationships
 */
function detectCircularReferences(issues: HierarchyIssueSpec[]): { hasCircular: boolean; cycle: string[] } {
  const graph = new Map<number, number>();
  
  // Build parent reference graph
  issues.forEach((issue, index) => {
    if (issue.parent) {
      // Try to parse as index
      const parentIndex = parseInt(issue.parent, 10);
      if (!isNaN(parentIndex) && parentIndex >= 0 && parentIndex < issues.length) {
        graph.set(index, parentIndex);
      } else {
        // Try to find by summary
        const parentIdx = issues.findIndex(i => i.summary === issue.parent);
        if (parentIdx !== -1) {
          graph.set(index, parentIdx);
        }
      }
    }
  });
  
  // Detect cycles using DFS
  const visited = new Set<number>();
  const recStack = new Set<number>();
  
  function hasCycle(node: number, path: number[]): { found: boolean; cycle: number[] } {
    visited.add(node);
    recStack.add(node);
    path.push(node);
    
    const parent = graph.get(node);
    if (parent !== undefined) {
      if (!visited.has(parent)) {
        const result = hasCycle(parent, path);
        if (result.found) return result;
      } else if (recStack.has(parent)) {
        // Found cycle
        const cycleStart = path.indexOf(parent);
        return { found: true, cycle: path.slice(cycleStart) };
      }
    }
    
    recStack.delete(node);
    path.pop();
    return { found: false, cycle: [] };
  }
  
  for (let i = 0; i < issues.length; i++) {
    if (!visited.has(i)) {
      const result = hasCycle(i, []);
      if (result.found) {
        const cycleSummaries = result.cycle.map(idx => issues[idx].summary);
        return { hasCircular: true, cycle: cycleSummaries };
      }
    }
  }
  
  return { hasCircular: false, cycle: [] };
}
