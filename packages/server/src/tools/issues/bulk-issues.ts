/**
 * bulkIssues — consolidated bulk-issue tool.
 *
 * Replaces: bulkCreateIssues, bulkUpdateIssues, createIssuesWithHierarchy
 *
 * Actions:
 *   create              — create multiple unrelated issues at once
 *   createWithHierarchy — create multiple issues with parent-child relationships
 *   update              — update multiple issues (uniform or per-issue mode)
 */

import { registerTool } from "../registry.js";
import { getRepositoryContainer } from "../../ports/container.js";
// TODO: migrate to port layer — currently calls YouTrack directly (see src/ports/)
import * as Issues from "../../youtrack/issues.js";
import { createLink } from "../../youtrack/issue-links.js";
import { getYouTrackClient } from "../../youtrack/client.js";
import {
  validateProjectKey,
  validateIssueSummary,
  validateIssueDescription,
  validateIssueTags,
} from "../validation/issue-validation.js";
import { VALIDATION } from "../../config/index.js";
import { MCPError, ErrorType } from "../../error-handling.js";
import { createLogger, LogLevel } from "../../logging/logger.js";

const logger = createLogger("BulkIssues", LogLevel.INFO);

// ── Shared types ────────────────────────────────────────────────────────────

interface IssueSpec {
  summary: string;
  description?: string;
  type?: string;
  priority?: string;
  estimate?: number;
  assignee?: string;
  tags?: string[];
}

interface HierarchyIssueSpec extends IssueSpec {
  parent?: string;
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

// ── Helper: build custom fields from IssueSpec ──────────────────────────────

function buildFields(issue: IssueSpec, assignee?: string): Record<string, any> {
  const fields: Record<string, any> = {};
  const effectiveAssignee = issue.assignee || assignee;

  if (issue.type)                        fields.Type       = { name: issue.type,     $type: "EnumBundleElement" };
  if (issue.priority)                    fields.Priority   = { name: issue.priority, $type: "EnumBundleElement" };
  if (effectiveAssignee)                 fields.Assignee   = { login: effectiveAssignee, $type: "User" };
  if (issue.estimate !== undefined)      fields.Estimation = { minutes: Math.round(issue.estimate * 60), $type: "PeriodIssueCustomField" };
  if (issue.tags && issue.tags.length > 0) fields.Tags     = issue.tags.map((tag: string) => ({ name: tag }));

  return fields;
}

// ── detectCircularReferences (copied from create-issues-with-hierarchy) ─────

function detectCircularReferences(issues: HierarchyIssueSpec[]): { hasCircular: boolean; cycle: string[] } {
  const graph = new Map<number, number>();
  issues.forEach((issue, index) => {
    if (issue.parent) {
      const parentIndex = parseInt(issue.parent, 10);
      if (!isNaN(parentIndex) && parentIndex >= 0 && parentIndex < issues.length) {
        graph.set(index, parentIndex);
      } else {
        const parentIdx = issues.findIndex((i) => i.summary === issue.parent);
        if (parentIdx !== -1) graph.set(index, parentIdx);
      }
    }
  });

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
        return { hasCircular: true, cycle: result.cycle.map((idx) => issues[idx].summary) };
      }
    }
  }
  return { hasCircular: false, cycle: [] };
}

// ── Registration ─────────────────────────────────────────────────────────────

registerTool(
  "bulkIssues",
  "Bulk issue operations for YouTrack. " +
    "Use 'create' for flat lists of unrelated issues, " +
    "'createWithHierarchy' for issues with parent-child (subtask) relationships, " +
    "'update' for updating multiple existing issues at once (uniform or per-issue mode). " +
    "For a single issue, use 'manageIssues' instead.",
  "issues",
  {
    action: {
      type: "string",
      description:
        "Action to perform: 'create' (bulk create unrelated issues), 'createWithHierarchy' (create issues with parent-child structure), 'update' (bulk update existing issues)",
      enum: ["create", "createWithHierarchy", "update"],
      required: true,
    },

    // ── create / createWithHierarchy ──────────────────────────────────────
    project: {
      type: "string",
      description:
        "Project key (e.g., 'TH'). Required for 'create' and 'createWithHierarchy' actions.",
      pattern: "^[A-Z][A-Z0-9]*$",
      maxLength: 10,
      required: false,
    },
    issues: {
      type: "array",
      description:
        "Array of issue specifications. Each must have a summary. For 'createWithHierarchy', issues can include a 'parent' field referencing another issue by array index (e.g., '0') or exact summary text.",
      required: false,
      items: {
        type: "object",
        properties: {
          summary: {
            type: "string",
            description: "Issue TITLE/HEADLINE",
            minLength: VALIDATION.MIN_SUMMARY_LENGTH,
            maxLength: VALIDATION.MAX_SUMMARY_LENGTH,
            required: true,
          },
          description: {
            type: "string",
            description: "Detailed BODY TEXT",
            maxLength: VALIDATION.MAX_DESCRIPTION_LENGTH,
            required: false,
          },
          type: {
            type: "string",
            description: "Issue type (e.g., 'Task', 'Bug', 'Epic')",
            required: false,
          },
          priority: {
            type: "string",
            description: "Issue priority",
            enum: ["Show-stopper", "Critical", "Major", "Normal"],
            required: false,
          },
          estimate: {
            type: "number",
            description: "Time estimate in hours",
            minimum: 0,
            required: false,
          },
          assignee: {
            type: "string",
            description: "Assignee login (overrides defaultAssignee)",
            required: false,
          },
          tags: {
            type: "array",
            description: "Tag names",
            items: { type: "string" },
            required: false,
          },
          parent: {
            type: "string",
            description:
              "Parent reference for 'createWithHierarchy' — array index (e.g., '0') or exact summary text. Leave empty for top-level issues.",
            required: false,
          },
        },
        required: ["summary"],
      },
    },
    defaultAssignee: {
      type: "string",
      description:
        "Default assignee login applied to all issues unless overridden per issue. Optional for 'create' and 'createWithHierarchy'.",
      required: false,
    },

    // ── update ────────────────────────────────────────────────────────────
    mode: {
      type: "string",
      description:
        "Update mode for 'update' action: 'uniform' (same fields to all issues) or 'per-issue' (different fields per issue).",
      enum: ["uniform", "per-issue"],
      required: false,
    },
    issueIds: {
      type: "array",
      description:
        "Array of issue IDs to update. Required for 'update' action in 'uniform' mode.",
      required: false,
      items: { type: "string" },
    },
    updateFields: {
      type: "array",
      description:
        "Field updates to apply to all issues (uniform mode). Use manageProjects getFieldValues to discover valid field names and values for the project before bulk-updating.",
      required: false,
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Field name (e.g., 'State', 'Priority', 'Assignee')" },
          value: { type: "string", description: "New field value — must exactly match a valid value for this field" },
        },
        required: ["name", "value"],
      },
    },
    updates: {
      type: "array",
      description:
        "Per-issue updates for 'update' action in 'per-issue' mode. Each entry specifies an issueId and its field changes.",
      required: false,
      items: {
        type: "object",
        properties: {
          issueId: { type: "string", description: "Issue ID" },
          fields: {
            type: "array",
            description: "Field updates for this issue",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "Field name" },
                value: { type: "string", description: "New value" },
              },
            },
          },
        },
      },
    },
    responseFormat: {
      type: "string",
      description:
        "Response format for 'update' action: 'compact' (issueId + status only, faster) or 'detailed' (full issue objects, default).",
      required: false,
      enum: ["compact", "detailed"],
    },
    batchSize: {
      type: "number",
      description:
        "Batch size for 'update' action (default 50, range 10-100). Smaller batches reduce memory usage.",
      required: false,
    },
    concurrency: {
      type: "number",
      description:
        "Concurrency limit for 'update' action (default 10, range 1-50). Higher values increase throughput.",
      required: false,
    },
  },
  async ({
    action,
    // create / createWithHierarchy
    project,
    issues,
    defaultAssignee,
    // update
    mode,
    issueIds,
    updateFields,
    updates,
    responseFormat,
    batchSize,
    concurrency,
  }) => {
    switch (action) {
      // ── create ───────────────────────────────────────────────────────────
      case "create": {
        if (!project) throw new MCPError("project is required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT" });
        if (!issues)  throw new MCPError("issues array is required for 'create' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ISSUES" });

        validateProjectKey(project);
        logger.info("Starting bulk issue creation", { project, issueCount: issues.length });

        if (!Array.isArray(issues) || issues.length === 0) {
          throw new MCPError("Issues array cannot be empty", ErrorType.PARAMETER_ERROR, {
            code: "EMPTY_ISSUES_ARRAY",
            suggestions: ["Provide at least one issue specification"],
          });
        }

        issues.forEach((issue: IssueSpec, index: number) => {
          try {
            validateIssueSummary(issue.summary);
            if (issue.description) validateIssueDescription(issue.description);
            if (issue.tags) validateIssueTags(issue.tags);
          } catch (error) {
            if (error instanceof MCPError) {
              throw new MCPError(
                `Validation failed for issue at index ${index}: ${error.message}`,
                error.type,
                { code: error.code, details: { ...error.details, index, issueSummary: issue.summary }, suggestions: error.suggestions, toolName: error.toolName }
              );
            }
            throw error;
          }
        });

        const issueRepo = getRepositoryContainer().issues;
        const results = await Promise.allSettled(
          issues.map(async (issue: IssueSpec, index: number) => {
            const fields = buildFields(issue, defaultAssignee);
            const created = await issueRepo.create(project, issue.summary, { description: issue.description, ...fields });
            return { index, issue: created, originalSummary: issue.summary };
          })
        );

        const created: CreatedIssue[] = [];
        const failed: FailedIssue[] = [];

        results.forEach((result, index) => {
          if (result.status === "fulfilled") {
            const { issue } = result.value;
            created.push({ id: issue.id, idReadable: issue.idReadable, summary: issue.summary, url: `${getYouTrackClient().getBaseUrl()}/issue/${issue.idReadable}` });
            logger.debug("Issue created", { index, issueId: issue.idReadable });
          } else {
            const errorMessage = result.reason instanceof Error ? result.reason.message : String(result.reason);
            failed.push({ summary: issues[index].summary, error: errorMessage, index });
            logger.warn("Issue creation failed", { index, error: errorMessage });
          }
        });

        logger.info("Bulk create completed", { project, total: issues.length, successful: created.length, failed: failed.length });
        return { created, failed, summary: { totalIssues: issues.length, successfulIssues: created.length, failedIssues: failed.length } };
      }

      // ── createWithHierarchy ──────────────────────────────────────────────
      case "createWithHierarchy": {
        if (!project) throw new MCPError("project is required for 'createWithHierarchy' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_PROJECT" });
        if (!issues)  throw new MCPError("issues array is required for 'createWithHierarchy' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_ISSUES" });

        validateProjectKey(project);
        logger.info("Starting hierarchy issue creation", { project, issueCount: issues.length });

        if (!Array.isArray(issues) || issues.length === 0) {
          throw new MCPError("Issues array cannot be empty", ErrorType.PARAMETER_ERROR, { code: "EMPTY_ISSUES_ARRAY" });
        }

        const hasParentReferences = issues.some((issue: HierarchyIssueSpec) => issue.parent !== undefined && issue.parent !== null && issue.parent !== "");
        if (!hasParentReferences) {
          throw new MCPError(
            "At least one issue must have a parent reference. For creating unrelated issues without hierarchy, use action 'create' instead.",
            ErrorType.PARAMETER_ERROR,
            { code: "NO_HIERARCHY_DETECTED", suggestions: ["Add a 'parent' field to at least one issue", "Use action 'create' for flat lists"] }
          );
        }

        issues.forEach((issue: HierarchyIssueSpec, index: number) => {
          try {
            validateIssueSummary(issue.summary);
            if (issue.description) validateIssueDescription(issue.description);
            if (issue.tags) validateIssueTags(issue.tags);
          } catch (error) {
            if (error instanceof MCPError) {
              throw new MCPError(
                `Validation failed for issue at index ${index}: ${error.message}`,
                error.type,
                { code: error.code, details: { ...error.details, index }, suggestions: error.suggestions, toolName: error.toolName }
              );
            }
            throw error;
          }
        });

        const circularCheck = detectCircularReferences(issues as HierarchyIssueSpec[]);
        if (circularCheck.hasCircular) {
          throw new MCPError(
            `Circular parent references detected: ${circularCheck.cycle.join(" -> ")}`,
            ErrorType.PARAMETER_ERROR,
            { code: "CIRCULAR_REFERENCE", details: { cycle: circularCheck.cycle }, suggestions: ["Remove circular parent references from your issue hierarchy"] }
          );
        }

        const issueRepo = getRepositoryContainer().issues;

        // Phase 1: create all issues
        logger.info("Phase 1: Creating all issues");
        const creationResults = await Promise.allSettled(
          issues.map(async (issue: HierarchyIssueSpec, index: number) => {
            const fields = buildFields(issue, defaultAssignee);
            const created = await issueRepo.create(project, issue.summary, { description: issue.description, ...fields });
            return { index, issue: created, originalSummary: issue.summary, parentRef: issue.parent };
          })
        );

        const created: Array<CreatedIssue & { parent?: string }> = [];
        const failed: FailedIssue[] = [];
        const referenceMap = new Map<string, string>();

        creationResults.forEach((result, index) => {
          if (result.status === "fulfilled") {
            const { issue, originalSummary, parentRef } = result.value;
            created.push({ id: issue.id, idReadable: issue.idReadable, summary: issue.summary, url: `${getYouTrackClient().getBaseUrl()}/issue/${issue.idReadable}`, parent: parentRef });
            referenceMap.set(index.toString(), issue.idReadable);
            referenceMap.set(originalSummary, issue.idReadable);
          } else {
            const errorMessage = result.reason instanceof Error ? result.reason.message : String(result.reason);
            failed.push({ summary: issues[index].summary, error: errorMessage, index });
          }
        });

        logger.info("Phase 1 completed", { successful: created.length, failed: failed.length });

        // Phase 2: establish parent-child links
        logger.info("Phase 2: Creating subtask links");
        const links: any[] = [];
        const hierarchy: Record<string, string[]> = {};

        const linkResults = await Promise.all(
          created
            .filter((issue) => issue.parent)
            .map(async (issue) => {
              const parentId = referenceMap.get(issue.parent!);
              if (!parentId) {
                return { from: issue.idReadable, to: issue.parent!, status: "failed" as const, error: `Parent reference '${issue.parent}' not found` };
              }
              try {
                await createLink(issue.idReadable, parentId, "Subtask", "outward");
                if (!hierarchy[parentId]) hierarchy[parentId] = [];
                hierarchy[parentId].push(issue.idReadable);
                return { from: issue.idReadable, to: parentId, status: "created" as const };
              } catch (error) {
                const errorMessage = error instanceof Error ? error.message : String(error);
                return { from: issue.idReadable, to: parentId, status: "failed" as const, error: errorMessage };
              }
            })
        );
        links.push(...linkResults);

        const successfulLinks = links.filter((l) => l.status === "created").length;
        logger.info("Hierarchy creation completed", { total: issues.length, successful: created.length, failed: failed.length, links: successfulLinks });

        return { created, failed, hierarchy, links, summary: { totalIssues: issues.length, successfulIssues: created.length, failedIssues: failed.length, hierarchyLinks: successfulLinks } };
      }

      // ── update ────────────────────────────────────────────────────────────
      case "update": {
        if (!mode) throw new MCPError("mode is required for 'update' action", ErrorType.PARAMETER_ERROR, { code: "MISSING_MODE" });

        if (mode === "uniform") {
          if (!issueIds || !updateFields) throw new MCPError("issueIds and updateFields are required for 'uniform' mode", ErrorType.PARAMETER_ERROR, { code: "MISSING_REQUIRED_FIELDS" });

          const fieldsObject: Record<string, any> = {};
          for (const field of updateFields) {
            fieldsObject[field.name] = field.value;
          }

          const options: any = {};
          if (responseFormat) options.responseFormat = responseFormat;
          if (batchSize !== undefined) options.batchSize = batchSize;
          if (concurrency !== undefined) options.concurrency = concurrency;

          return Issues.bulkUpdateIssues(
            { issueIds, fields: fieldsObject },
            Object.keys(options).length > 0 ? options : undefined
          );
        } else if (mode === "per-issue") {
          if (!updates) throw new MCPError("updates array is required for 'per-issue' mode", ErrorType.PARAMETER_ERROR, { code: "MISSING_UPDATES" });

          const normalizedUpdates = updates.map((u: any) => ({
            issueId: u.issueId,
            fields: u.fields.reduce((acc: Record<string, any>, f: any) => ({ ...acc, [f.name]: f.value }), {}),
          }));

          const options: any = {};
          if (responseFormat) options.responseFormat = responseFormat;
          if (batchSize !== undefined) options.batchSize = batchSize;
          if (concurrency !== undefined) options.concurrency = concurrency;

          return Issues.bulkUpdateIssues(
            { updates: normalizedUpdates },
            Object.keys(options).length > 0 ? options : undefined
          );
        } else {
          throw new MCPError(`Invalid mode: ${mode}`, ErrorType.PARAMETER_ERROR, { code: "INVALID_MODE", details: { validModes: ["uniform", "per-issue"] } });
        }
      }

      default:
        throw new MCPError(`Invalid action: ${action}`, ErrorType.PARAMETER_ERROR, {
          code: "INVALID_ACTION",
          suggestions: ["Valid actions: create, createWithHierarchy, update"],
        });
    }
  },
  {
    title: "Bulk Issue Operations",
    annotations: { readOnlyHint: false },
  }
);
