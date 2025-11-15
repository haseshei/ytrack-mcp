/**
 * Bulk create issues tool - creates multiple UNRELATED issues in one operation
 * 
 * This tool is specifically for creating flat lists of independent issues with NO parent-child relationships.
 * For issues with hierarchy (parent-child relationships), use createIssuesWithHierarchy instead.
 */

import { registerTool } from "../registry.js";
import { createIssue } from "../../youtrack/issues.js";
import {
  validateProjectKey,
  validateIssueSummary,
  validateIssueDescription,
  validateIssueTags,
} from "../validation/issue-validation.js";
import { VALIDATION } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { createLogger, LogLevel } from "../../logging/logger.js";

const logger = createLogger('BulkCreateIssues', LogLevel.INFO);

interface IssueSpec {
  summary: string;
  description?: string;
  type?: string;
  priority?: string;
  estimate?: number;
  assignee?: string;
  tags?: string[];
}

interface BulkCreateIssuesInput {
  project: string;
  issues: IssueSpec[];
  defaultAssignee?: string;
}

interface CreatedIssue {
  id: string;
  idReadable: string;
  summary: string;
  url: string;
}

interface FailedIssue {
  summary: string;
  error: string;
  index: number;
}

interface BulkCreateResult {
  created: CreatedIssue[];
  failed: FailedIssue[];
  summary: {
    totalIssues: number;
    successfulIssues: number;
    failedIssues: number;
  };
}

registerTool(
  "bulkCreateIssues",
  "Creates multiple UNRELATED YouTrack issues in a single operation - use this ONLY for flat lists of independent issues with NO parent-child relationships. " +
  "Examples: creating 5 separate bug reports, 10 independent tasks, or multiple feature requests that are not related to each other. " +
  "This tool does NOT create any links or relationships between issues. " +
  "IMPORTANT: If you need parent-child relationships (like an Epic with child Tasks), you MUST use createIssuesWithHierarchy instead. " +
  "The 'summary' parameter is the issue TITLE (the short headline), and 'description' is the detailed body text. " +
  "Each issue can have its own type, priority, estimate, assignee, and tags. " +
  "A defaultAssignee can be specified to apply to all issues unless overridden per issue. " +
  "The tool handles partial failures gracefully - if some issues fail to create, others will still be created and detailed error information will be provided.",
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
      description: "Array of issue specifications to create. Each issue must have a summary (title) and can optionally include description, type, priority, estimate, assignee, and tags.",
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
  async ({ project, issues, defaultAssignee }): Promise<BulkCreateResult> => {
    logger.info('Starting bulk issue creation', {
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
            "Example: issues: [{ summary: 'Fix login bug', type: 'Bug' }]"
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

    // Create all issues concurrently using Promise.allSettled for partial failure handling
    const results = await Promise.allSettled(
      issues.map(async (issue, index) => {
        // Determine assignee (per-issue assignee overrides default)
        const assignee = issue.assignee || defaultAssignee;

        // Build fields object for issue creation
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

        // Create the issue
        const createdIssue = await createIssue(
          project,
          issue.summary,
          issue.description,
          fields
        );

        return {
          index,
          issue: createdIssue,
          originalSummary: issue.summary
        };
      })
    );

    // Separate successful and failed issue creations
    const created: CreatedIssue[] = [];
    const failed: FailedIssue[] = [];

    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        const { issue } = result.value;
        created.push({
          id: issue.id,
          idReadable: issue.idReadable,
          summary: issue.summary,
          url: `${process.env.YT_BASE}/issue/${issue.idReadable}`
        });
        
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

    logger.info('Bulk issue creation completed', {
      project,
      total: issues.length,
      successful: created.length,
      failed: failed.length
    });

    return {
      created,
      failed,
      summary: {
        totalIssues: issues.length,
        successfulIssues: created.length,
        failedIssues: failed.length
      }
    };
  },
  {
    title: "Bulk Create Issues",
    annotations: { readOnlyHint: false },
  }
);
