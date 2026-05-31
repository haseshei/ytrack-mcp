/**
 * Link issues tool - creates links between existing YouTrack issues
 *
 * This tool links existing issues together with various relationship types.
 * Use this when you need to establish relationships between issues that already exist.
 */

import { registerTool } from "../registry.js";
// TODO: migrate to port layer — currently calls YouTrack directly (see src/ports/)
import { createLink, validateIssueIds, LinkDirection } from "../../youtrack/issue-links.js";
import { validateProjectKey } from "../validation/issue-validation.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { createLogger, LogLevel } from "../../logging/logger.js";

const logger = createLogger('LinkIssues', LogLevel.INFO);

interface LinkSpec {
  from: string;
  to: string;
  type: string;
  direction?: LinkDirection;
}

interface LinkIssuesInput {
  project: string;
  links: LinkSpec[];
}

interface LinkResult {
  from: string;
  to: string;
  type: string;
  status: 'created' | 'failed';
  error?: string;
}

interface LinkIssuesResult {
  links: LinkResult[];
  summary: {
    totalLinks: number;
    successfulLinks: number;
    failedLinks: number;
  };
  configurationIssues: {
    missingLinkTypes: string[];
    invalidIssueIds: string[];
  };
}

registerTool(
  "linkIssues",
  "Creates links between existing YouTrack issues. " +
  "Use this when you need to establish relationships between issues that already exist " +
  "(e.g., marking one issue as a subtask of another, creating a dependency between two issues, or relating issues to each other). " +
  "Supports all YouTrack link types including Subtask, Depends, Relates, Duplicates, and custom project-specific link types. " +
  "Requires valid issue IDs (e.g., 'TH-123', 'PROJ-456'). " +
  "The tool validates that all issue IDs exist before creating links and handles partial failures gracefully - " +
  "if some links fail to create, others will still be created and detailed error information will be provided. " +
  "Link direction: 'outward' (default) means 'from' issue links TO 'to' issue, 'inward' means reverse direction. " +
  "For subtask links, use outward direction where 'from' is the child and 'to' is the parent (child is subtask of parent).",
  "issues",
  {
    project: {
      type: "string",
      description: "Project key - uppercase letters and numbers only (e.g., 'TH', 'PROJ', 'DEV123')",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: true,
    },
    links: {
      type: "array",
      description: "Array of link specifications. Each link defines a relationship between two existing issues.",
      required: true,
      items: {
        type: "object",
        properties: {
          from: {
            type: "string",
            description: "Source issue ID (e.g., 'TH-123'). For subtask links, this is the child issue.",
            required: true,
          },
          to: {
            type: "string",
            description: "Target issue ID (e.g., 'TH-456'). For subtask links, this is the parent issue.",
            required: true,
          },
          type: {
            type: "string",
            description: "Link type name (e.g., 'Subtask', 'Depends', 'Relates', 'Duplicates', or custom project-specific types)",
            required: true,
          },
          direction: {
            type: "string",
            description: "Link direction: 'outward' (default, from -> to) or 'inward' (to -> from). For subtask links, use 'outward' where from is child and to is parent.",
            enum: ["outward", "inward"],
            required: false,
          },
        },
        required: ["from", "to", "type"],
      },
    },
  },
  async ({ project, links }): Promise<LinkIssuesResult> => {
    logger.info('Starting link creation', {
      project,
      linkCount: links.length
    });

    // Validate project key
    validateProjectKey(project);

    // Validate that links array is not empty
    if (!Array.isArray(links) || links.length === 0) {
      throw new MCPError(
        "Links array cannot be empty",
        ErrorType.PARAMETER_ERROR,
        {
          code: "EMPTY_LINKS_ARRAY",
          details: { links },
          suggestions: [
            "Provide at least one link specification in the links array",
            "Example: links: [{ from: 'TH-123', to: 'TH-100', type: 'Subtask' }]"
          ]
        }
      );
    }

    // Collect all unique issue IDs from links
    const allIssueIds = new Set<string>();
    links.forEach(link => {
      allIssueIds.add(link.from);
      allIssueIds.add(link.to);
    });

    logger.debug('Validating issue IDs', {
      uniqueIssueIds: allIssueIds.size
    });

    // Validate that all issue IDs exist before attempting to create links
    const validation = await validateIssueIds(Array.from(allIssueIds));
    
    if (validation.invalid.length > 0) {
      logger.warn('Invalid issue IDs detected', {
        invalidIds: validation.invalid
      });

      throw new MCPError(
        `Cannot create links: ${validation.invalid.length} issue ID(s) do not exist: ${validation.invalid.join(', ')}`,
        ErrorType.PARAMETER_ERROR,
        {
          code: "INVALID_ISSUE_IDS",
          details: {
            invalidIssueIds: validation.invalid,
            validIssueIds: validation.valid
          },
          suggestions: [
            "Verify that all issue IDs are correct and exist in YouTrack",
            "Check for typos in issue IDs",
            "Ensure you have access to all referenced issues",
            "Use searchIssues to find valid issue IDs"
          ]
        }
      );
    }

    logger.info('All issue IDs validated successfully', {
      validIds: validation.valid.length
    });

    // Create all links using Promise.allSettled for partial failure handling
    const results = await Promise.allSettled(
      links.map(async (link) => {
        const direction = link.direction || 'outward';
        
        await createLink(
          link.from,
          link.to,
          link.type,
          direction
        );

        return {
          from: link.from,
          to: link.to,
          type: link.type,
          direction
        };
      })
    );

    // Separate successful and failed link creations
    const linkResults: LinkResult[] = [];
    const missingLinkTypes = new Set<string>();

    results.forEach((result, index) => {
      const link = links[index];
      
      if (result.status === 'fulfilled') {
        linkResults.push({
          from: link.from,
          to: link.to,
          type: link.type,
          status: 'created'
        });
        
        logger.debug('Link created successfully', {
          from: link.from,
          to: link.to,
          type: link.type
        });
      } else {
        const errorMessage = result.reason instanceof Error 
          ? result.reason.message 
          : String(result.reason);
        
        linkResults.push({
          from: link.from,
          to: link.to,
          type: link.type,
          status: 'failed',
          error: errorMessage
        });
        
        // Check if error is due to missing link type
        if (errorMessage.toLowerCase().includes('link type') || 
            errorMessage.toLowerCase().includes('not found') ||
            errorMessage.toLowerCase().includes('unavailable')) {
          missingLinkTypes.add(link.type);
        }
        
        logger.warn('Link creation failed', {
          from: link.from,
          to: link.to,
          type: link.type,
          error: errorMessage
        });
      }
    });

    const successfulLinks = linkResults.filter(l => l.status === 'created').length;
    const failedLinks = linkResults.filter(l => l.status === 'failed').length;

    logger.info('Link creation completed', {
      project,
      total: links.length,
      successful: successfulLinks,
      failed: failedLinks,
      missingLinkTypes: Array.from(missingLinkTypes)
    });

    return {
      links: linkResults,
      summary: {
        totalLinks: links.length,
        successfulLinks,
        failedLinks
      },
      configurationIssues: {
        missingLinkTypes: Array.from(missingLinkTypes),
        invalidIssueIds: [] // Already validated above, so this will always be empty
      }
    };
  },
  {
    title: "Link Issues",
    annotations: { readOnlyHint: false },
  }
);
