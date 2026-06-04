/**
 * Issue parameter validation functions
 */

import {
  ValidationError,
  validateRequired,
} from "./common-validation.js";
import { VALIDATION } from "../../config/index.js";

/**
 * Parameters for single issue creation
 */
export interface CreateIssueParams {
  project: string;
  summary: string;
  description?: string | undefined;
  type?: string | undefined;
  priority?: string | undefined;
  assignee?: string | undefined;
  state?: string | undefined;
  tags?: string[] | undefined;
}

/**
 * Validate all parameters for single issue creation
 */
export function validateIssueCreation(params: CreateIssueParams): void {
  // Validate required fields
  validateRequired(params.project, "project");
  validateRequired(params.summary, "summary");

  // Validate project key format
  validateProjectKey(params.project);

  // Validate summary
  validateIssueSummary(params.summary);

  // Validate optional description
  if (params.description !== undefined && params.description !== null) {
    validateIssueDescription(params.description);
  }

  // Validate optional tags
  if (params.tags !== undefined && params.tags !== null) {
    validateIssueTags(params.tags);
  }
}

/**
 * Validate project key format
 * Project keys must start with uppercase letter and contain only uppercase letters and numbers
 */
export function validateProjectKey(key: string): void {
  validateRequired(key, "project key");

  // Check length
  if (key.length < 1) {
    throw new ValidationError(
      "Project key cannot be empty",
      "PROJECT_KEY_EMPTY",
      { key },
      [
        "Provide a valid project key (e.g., 'PROJ', 'TH', 'DEV')",
        "Use manageProjects with action 'list' to see available projects"
      ]
    );
  }

  if (key.length > 10) {
    throw new ValidationError(
      `Project key '${key}' is too long (${key.length} characters). YouTrack project keys must not exceed 10 characters.`,
      "PROJECT_KEY_TOO_LONG",
      { key, length: key.length, maxLength: 10 },
      [
        "Shorten the project key to 10 characters or less",
        "Use a standard project abbreviation (e.g., 'MYPROJECT' → 'MYPROJ')",
        "Check the actual project key in YouTrack - it may be shorter than the project name"
      ]
    );
  }

  // Check format: must start with uppercase letter, contain only uppercase letters and numbers
  const projectKeyPattern = /^[A-Z][A-Z0-9]*$/;
  if (!projectKeyPattern.test(key)) {
    throw new ValidationError(
      `Invalid project key format: '${key}'. YouTrack project keys must start with an uppercase letter and contain only uppercase letters and numbers.`,
      "PROJECT_KEY_INVALID_FORMAT",
      { key, pattern: projectKeyPattern.source },
      [
        "Use only uppercase letters and numbers (e.g., 'PROJ', 'TH', 'DEV123')",
        "Start with an uppercase letter (A-Z)",
        "Remove any special characters, spaces, hyphens, or lowercase letters",
        "Example valid keys: 'TH', 'PROJ', 'DEV', 'TEAM1', 'BACKEND'"
      ]
    );
  }
}

/**
 * Validate issue summary
 */
export function validateIssueSummary(summary: string): void {
  validateRequired(summary, "summary");

  // Check for empty or whitespace-only summary
  if (summary.trim().length === 0) {
    throw new ValidationError(
      "Issue summary cannot be empty or contain only whitespace",
      "SUMMARY_EMPTY",
      { summary },
      [
        "Provide a meaningful summary describing the issue",
        "Example: 'Fix login button not responding on mobile'",
        "Example: 'Implement user authentication with OAuth'"
      ]
    );
  }

  // Check minimum length
  if (summary.trim().length < VALIDATION.MIN_SUMMARY_LENGTH) {
    throw new ValidationError(
      `Issue summary is too short (${summary.trim().length} characters). Summaries must be at least ${VALIDATION.MIN_SUMMARY_LENGTH} characters to be meaningful.`,
      "SUMMARY_TOO_SHORT",
      { summary, length: summary.trim().length, minLength: VALIDATION.MIN_SUMMARY_LENGTH },
      [
        `Provide a more descriptive summary (at least ${VALIDATION.MIN_SUMMARY_LENGTH} characters)`,
        "Include key information about the issue",
        "Example: 'Fix login bug' instead of 'Fix'",
        "Example: 'Add search feature' instead of 'Add'"
      ]
    );
  }

  // Check maximum length
  if (summary.length > VALIDATION.MAX_SUMMARY_LENGTH) {
    throw new ValidationError(
      `Issue summary is too long (${summary.length} characters). YouTrack limits summaries to ${VALIDATION.MAX_SUMMARY_LENGTH} characters.`,
      "SUMMARY_TOO_LONG",
      { summary: summary.substring(0, VALIDATION.PREVIEW_LENGTH) + "...", length: summary.length, maxLength: VALIDATION.MAX_SUMMARY_LENGTH },
      [
        `Shorten the summary to ${VALIDATION.MAX_SUMMARY_LENGTH} characters or less`,
        "Move detailed information to the description field",
        "Focus on the main issue in the summary",
        "Example: 'Implement user authentication' instead of 'Implement comprehensive user authentication system with OAuth, JWT tokens, password reset, email verification, and two-factor authentication support'"
      ]
    );
  }
}

/**
 * Validate issue description
 */
export function validateIssueDescription(description: string): void {
  // Description is optional, but if provided should not be too long
  if (description.length > VALIDATION.MAX_DESCRIPTION_LENGTH) {
    throw new ValidationError(
      `Issue description is too long (${description.length} characters). YouTrack limits descriptions to ${VALIDATION.MAX_DESCRIPTION_LENGTH} characters.`,
      "DESCRIPTION_TOO_LONG",
      { length: description.length, maxLength: VALIDATION.MAX_DESCRIPTION_LENGTH },
      [
        `Shorten the description to ${VALIDATION.MAX_DESCRIPTION_LENGTH} characters or less`,
        "Consider using attachments for large content (logs, documents, etc.)",
        "Break down the information into multiple sections or comments",
        "Move detailed technical specifications to attached documents"
      ]
    );
  }
}

/**
 * Validate issue tags
 */
export function validateIssueTags(tags: string[]): void {
  if (!Array.isArray(tags)) {
    throw new ValidationError(
      "Tags must be an array of strings",
      "TAGS_INVALID_TYPE",
      { tags },
      [
        "Provide tags as an array of strings",
        "Example: tags: ['bug', 'urgent']",
        "Example: tags: ['frontend', 'ui', 'mobile']"
      ]
    );
  }

  if (tags.length > 20) {
    throw new ValidationError(
      `Too many tags (${tags.length}). YouTrack allows a maximum of 20 tags per issue.`,
      "TOO_MANY_TAGS",
      { count: tags.length, maxCount: 20 },
      [
        "Reduce the number of tags to 20 or less",
        "Use only the most relevant tags for categorization",
        "Consider using custom fields for additional metadata"
      ]
    );
  }

  // Validate each tag
  tags.forEach((tag, index) => {
    if (typeof tag !== "string") {
      throw new ValidationError(
        `Tag at index ${index} must be a string, got ${typeof tag}`,
        "TAG_INVALID_TYPE",
        { tag, index, actualType: typeof tag },
        [
          "Ensure all tags are strings",
          "Example: tags: ['bug', 'urgent'] not tags: [123, true]"
        ]
      );
    }

    if (tag.trim().length === 0) {
      throw new ValidationError(
        `Tag at index ${index} cannot be empty or contain only whitespace`,
        "TAG_EMPTY",
        { index },
        [
          "Remove empty tags from the array",
          "Ensure all tags have meaningful names",
          "Example: tags: ['bug', 'urgent'] not tags: ['bug', '', 'urgent']"
        ]
      );
    }

    if (tag.length > VALIDATION.MAX_TAG_LENGTH) {
      throw new ValidationError(
        `Tag at index ${index} is too long (${tag.length} characters). Tags must not exceed ${VALIDATION.MAX_TAG_LENGTH} characters.`,
        "TAG_TOO_LONG",
        { tag, index, length: tag.length, maxLength: VALIDATION.MAX_TAG_LENGTH },
        [
          `Shorten the tag to ${VALIDATION.MAX_TAG_LENGTH} characters or less`,
          "Use concise tag names (e.g., 'frontend' not 'frontend-user-interface-components')"
        ]
      );
    }
  });
}
