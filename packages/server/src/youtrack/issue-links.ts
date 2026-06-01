// Shared link creation logic for YouTrack issues
// Used by multiple tools: linkIssues, createIssuesWithHierarchy, and bulk-operations

import { getYouTrackClient } from "./client.js";
import { MCPError, ErrorType } from "../error-handling.js";
import { createLogger, LogLevel } from "../logging/logger.js";

const client = () => getYouTrackClient();
const logger = createLogger('IssueLinks', LogLevel.INFO);

/**
 * Link direction for YouTrack issue links
 * - outward: from issue links TO to issue (e.g., child is subtask of parent)
 * - inward: to issue links TO from issue (reverse direction)
 */
export type LinkDirection = 'outward' | 'inward';

/**
 * Creates a link between two YouTrack issues using the commands API with fallback to links API
 * 
 * @param fromIssueId - Source issue ID (e.g., "2-123" or "TH-123")
 * @param toIssueId - Target issue ID (e.g., "2-456" or "TH-456")
 * @param linkType - Link type name (e.g., "Subtask", "Depends", "Relates", "Duplicates")
 * @param direction - Link direction: 'outward' (default) or 'inward'
 * @returns Promise that resolves when link is created
 * @throws MCPError if link creation fails
 */
export async function createLink(
  fromIssueId: string,
  toIssueId: string,
  linkType: string,
  direction: LinkDirection = 'outward'
): Promise<void> {
  logger.debug('Creating issue link', { 
    from: fromIssueId, 
    to: toIssueId, 
    linkType, 
    direction 
  });

  try {
    // Get readable IDs for both issues (needed for commands API)
    const fromIssue = await getIssueReadableId(fromIssueId);
    const toIssue = await getIssueReadableId(toIssueId);

    // Try commands API first (preferred method)
    try {
      const command = buildLinkCommand(linkType, toIssue.idReadable, direction);
      
      await client().request('/api/commands', {
        method: 'POST',
        body: {
          query: command,
          issues: [{ idReadable: fromIssue.idReadable }]
        }
      });

      logger.info('Link created via commands API', {
        from: fromIssue.idReadable,
        to: toIssue.idReadable,
        linkType,
        direction
      });
      
      return;
    } catch (commandError) {
      logger.warn('Commands API failed, trying links API fallback', {
        error: commandError instanceof Error ? commandError.message : String(commandError)
      });

      // Fallback to links API (older method)
      await createLinkViaLinksAPI(fromIssue.id, toIssue.id, linkType, direction);
      
      logger.info('Link created via links API', {
        from: fromIssue.idReadable,
        to: toIssue.idReadable,
        linkType,
        direction
      });
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    
    logger.error('Failed to create link', {
      from: fromIssueId,
      to: toIssueId,
      linkType,
      error: errorMessage
    });

    if (error instanceof MCPError) {
      throw error;
    }

    throw new MCPError(
      `Failed to create ${linkType} link from ${fromIssueId} to ${toIssueId}: ${errorMessage}`,
      ErrorType.YOUTRACK_API_ERROR,
      {
        code: "LINK_CREATION_FAILED",
        details: {
          from: fromIssueId,
          to: toIssueId,
          linkType,
          direction,
          originalError: errorMessage
        },
        suggestions: [
          "Verify both issue IDs exist",
          "Check if the link type is available in the project",
          "Ensure you have permission to link issues",
          "Verify the link direction is correct"
        ]
      }
    );
  }
}

/**
 * Validates that all issue IDs exist in YouTrack
 * 
 * @param issueIds - Array of issue IDs to validate
 * @returns Object with valid and invalid issue ID arrays
 */
export async function validateIssueIds(
  issueIds: string[]
): Promise<{ valid: string[]; invalid: string[] }> {
  logger.debug('Validating issue IDs', { count: issueIds.length });

  const valid: string[] = [];
  const invalid: string[] = [];

  // Check each issue ID
  await Promise.all(
    issueIds.map(async (issueId) => {
      try {
        await client().request(`/api/issues/${encodeURIComponent(issueId)}?fields=id`);
        valid.push(issueId);
      } catch (error) {
        invalid.push(issueId);
      }
    })
  );

  logger.info('Issue ID validation complete', {
    total: issueIds.length,
    valid: valid.length,
    invalid: invalid.length
  });

  return { valid, invalid };
}

/**
 * Resolves a reference (index or summary) to an issue ID
 * 
 * @param references - Map of references to issue IDs (index -> ID, summary -> ID)
 * @param ref - Reference to resolve (e.g., "0", "1", "Implement authentication")
 * @returns Issue ID if found, undefined otherwise
 */
export function resolveReferences(
  references: Map<string, string>,
  ref: string
): string | undefined {
  return references.get(ref);
}

// Helper functions

/**
 * Gets the readable ID for an issue (handles both internal IDs and readable IDs)
 */
async function getIssueReadableId(issueId: string): Promise<{ id: string; idReadable: string }> {
  try {
    const issue = await client().request(
      `/api/issues/${encodeURIComponent(issueId)}?fields=id,idReadable`
    );
    return { id: issue.id, idReadable: issue.idReadable };
  } catch (error) {
    throw new MCPError(
      `Issue not found: ${issueId}`,
      ErrorType.PARAMETER_ERROR,
      {
        code: "ISSUE_NOT_FOUND",
        details: { issueId },
        suggestions: [
          "Check if the issue ID is correct",
          "Verify the issue exists in YouTrack",
          "Ensure you have access to the issue"
        ]
      }
    );
  }
}

/**
 * Builds a command string for the commands API based on link type and direction
 */
function buildLinkCommand(linkType: string, targetIssueId: string, direction: LinkDirection): string {
  // Normalize link type to lowercase for command building
  const normalizedType = linkType.toLowerCase();
  
  // Map link types to command syntax
  // Commands API uses specific syntax for different link types.
  // Both the exact YouTrack link-type name (e.g. "depend") and common aliases are listed.
  const commandMap: Record<string, string> = {
    'subtask': direction === 'outward' ? `subtask of ${targetIssueId}` : `parent for ${targetIssueId}`,
    'depend':  direction === 'outward' ? `depends on ${targetIssueId}` : `is required for ${targetIssueId}`,
    'depends': direction === 'outward' ? `depends on ${targetIssueId}` : `is required for ${targetIssueId}`,
    'depends on': direction === 'outward' ? `depends on ${targetIssueId}` : `is required for ${targetIssueId}`,
    'relates': `relates to ${targetIssueId}`,
    'relate': `relates to ${targetIssueId}`,
    'duplicates': direction === 'outward' ? `duplicates ${targetIssueId}` : `is duplicated by ${targetIssueId}`,
    'duplicate': direction === 'outward' ? `duplicates ${targetIssueId}` : `is duplicated by ${targetIssueId}`
  };
  
  // Return mapped command or generic link command for custom types
  return commandMap[normalizedType] || `${linkType} ${targetIssueId}`;
}

/**
 * Creates a link using the links API (fallback method)
 */
async function createLinkViaLinksAPI(
  fromIssueId: string,
  toIssueId: string,
  linkType: string,
  direction: LinkDirection
): Promise<void> {
  // For links API, we need to determine which issue to use as the base
  // and which direction to specify.
  // The body must be an array of link objects.
  const baseIssueId = direction === 'outward' ? fromIssueId : toIssueId;
  const linkedIssueId = direction === 'outward' ? toIssueId : fromIssueId;

  await client().request(`/api/issues/${encodeURIComponent(baseIssueId)}/links`, {
    method: 'POST',
    body: [
      {
        direction: direction === 'outward' ? 'OUTWARD' : 'INWARD',
        linkType: { name: linkType },
        issues: [{ id: linkedIssueId }]
      }
    ]
  });
}
