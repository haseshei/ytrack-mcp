/**
 * Hierarchy validation for bulk task creation
 * 
 * IMPORTANT: YouTrack has native parent-child relationships via subtask links.
 * This is a built-in feature that does NOT require custom field setup.
 * 
 * - Parent-child relationships are created using YouTrack's commands API or links API
 * - Subtask relationships form a tree structure (no circular references allowed)
 * - Dependencies (unlike hierarchy) may require project-specific custom fields
 * 
 * This validation module ensures:
 * - Parent references are valid (use task summary or zero-based index)
 * - No circular references exist in the hierarchy
 * - Task types are available in the project
 * - Dependencies reference valid tasks
 */

import { MCPError, ErrorType } from "../../error-handling.js";
import {
  ValidationResult,
  ValidationErrorDetail,
  ValidationWarning,
  createValidResult,
  addError,
  addWarning,
} from "../../tools/validation/common-validation.js";

/**
 * Task hierarchy item interface
 */
export interface TaskHierarchyItem {
  summary: string;
  description?: string;
  type: string;
  priority?: string;
  estimate?: number;
  parent?: string;
  dependencies?: string[];
  assignee?: string;
  tags?: string[];
}

/**
 * Project capabilities for validation
 */
export interface ProjectCapabilities {
  availableIssueTypes: string[];
  customFields: {
    estimation: string[];
    dependencies: string[];
  };
}

/**
 * Validate complete task hierarchy
 * Returns structured validation result with errors and warnings
 */
export function validateTaskHierarchy(
  tasks: TaskHierarchyItem[],
  projectCapabilities: ProjectCapabilities
): ValidationResult {
  const result = createValidResult();

  // Validate parent references
  const parentValidation = validateParentReferences(tasks);
  result.errors.push(...parentValidation.errors);
  result.warnings.push(...parentValidation.warnings);

  // Validate task types
  const typeValidation = validateTaskTypes(tasks, projectCapabilities);
  result.errors.push(...typeValidation.errors);
  result.warnings.push(...typeValidation.warnings);

  // Validate priorities
  const priorityValidation = validateTaskPriorities(tasks);
  result.errors.push(...priorityValidation.errors);
  result.warnings.push(...priorityValidation.warnings);

  // Validate dependency references
  const dependencyValidation = validateDependencyReferences(tasks);
  result.errors.push(...dependencyValidation.errors);
  result.warnings.push(...dependencyValidation.warnings);

  // Check for circular references
  const circularValidation = validateNoCircularReferences(tasks);
  result.errors.push(...circularValidation.errors);
  result.warnings.push(...circularValidation.warnings);

  result.isValid = result.errors.length === 0;
  return result;
}

/**
 * Validate parent references in task hierarchy
 */
export function validateParentReferences(
  tasks: TaskHierarchyItem[]
): ValidationResult {
  const result = createValidResult();
  const taskRefs = new Set<string>();

  // Collect all valid task references (summaries and indices)
  tasks.forEach((task, index) => {
    taskRefs.add(task.summary);
    taskRefs.add(index.toString());
  });

  // Validate each parent reference
  tasks.forEach((task, index) => {
    if (task.parent) {
      if (!taskRefs.has(task.parent)) {
        // Build helpful examples from available references (excluding the current task)
        // Show both summary and position number format for clarity
        const validRefs: string[] = [];
        tasks.forEach((t, i) => {
          if (i !== index) {
            validRefs.push(`"${t.summary}" or "${i}"`);
          }
        });
        
        const exampleText = validRefs.length > 0 
          ? `\n\nValid parent references in this batch:\n${validRefs.slice(0, 3).map(ref => `  - ${ref}`).join('\n')}`
          : '\n\nNo other tasks available to use as parent.';
        
        addError(
          result,
          "parent",
          `Invalid parent reference '${task.parent}' in task '${task.summary}' (task #${index + 1} in the array). The parent must reference another task in THIS batch using either the exact task summary or its position number (NOT a YouTrack issue ID like 'RWA-1').${exampleText}`,
          "INVALID_PARENT_REFERENCE",
          [
            "Parent references are resolved WITHIN this batch - you cannot reference existing YouTrack issues",
            "Use the exact summary of another task in this batch (e.g., parent: \"Setup Database\")",
            "Or use the position number starting from 0 (e.g., parent: \"0\" for 1st task, parent: \"1\" for 2nd task)",
            "Do NOT use YouTrack issue IDs like 'RWA-1' or 'TH-123' - those don't exist yet during batch creation",
            "Check for typos - the summary must match exactly, including capitalization",
            "A task cannot be its own parent"
          ],
          {
            taskIndex: index,
            taskSummary: task.summary,
            invalidParent: task.parent,
            availableParents: tasks
              .map((t, i) => ({ summary: t.summary, index: i }))
              .filter((_, i) => i !== index),
          }
        );
      }
    }
  });

  return result;
}

/**
 * Validate task types against project capabilities
 */
export function validateTaskTypes(
  tasks: TaskHierarchyItem[],
  projectCapabilities: ProjectCapabilities
): ValidationResult {
  const result = createValidResult();
  const availableTypes = projectCapabilities.availableIssueTypes;

  // Type variations mapping for common alternatives
  // Maps requested types to their common variations in YouTrack
  const typeVariations: Record<string, string[]> = {
    Story: ["User Story"],
    "User Story": ["Story"],
    Feature: ["Epic"],
    Epic: ["Feature"],
    task: ["Task"],  // Handle lowercase variations
    bug: ["Bug"],
    epic: ["Epic"],
    story: ["Story", "User Story"],
  };

  tasks.forEach((task, index) => {
    if (!availableTypes.includes(task.type)) {
      // Check if there's a common variation available
      const variations = typeVariations[task.type] || [];
      const matchingType = variations.find((variation) =>
        availableTypes.includes(variation)
      );

      if (matchingType) {
        // Add warning about type mapping
        addWarning(
          result,
          "type",
          `Task '${task.summary}': Type '${task.type}' will be mapped to '${matchingType}' (available in project)`,
          matchingType
        );
      } else {
        // Type not available and no variation found
        const typeExamples = availableTypes.slice(0, 3).map(t => `"${t}"`).join(', ');
        addError(
          result,
          "type",
          `Invalid task type '${task.type}' in task '${task.summary}'. The project only supports these issue types: ${availableTypes.join(", ")}`,
          "INVALID_TASK_TYPE",
          [
            `Use one of the available types: ${typeExamples}${availableTypes.length > 3 ? ', ...' : ''}`,
            "Check project configuration to see all available issue types",
            "Use manageProjects with assessCapabilities action to view project capabilities",
            "Contact your YouTrack administrator to add new issue types if needed"
          ],
          {
            taskIndex: index,
            taskSummary: task.summary,
            invalidType: task.type,
            availableTypes,
          }
        );
      }
    }
  });

  return result;
}

/**
 * Validate task priorities
 */
export function validateTaskPriorities(
  tasks: TaskHierarchyItem[]
): ValidationResult {
  const result = createValidResult();
  const validPriorities = ["Show-stopper", "Critical", "Major", "Normal"];

  tasks.forEach((task, index) => {
    if (task.priority && !validPriorities.includes(task.priority)) {
      addError(
        result,
        "priority",
        `Invalid priority '${task.priority}' in task '${task.summary}'. YouTrack supports these priority levels: ${validPriorities.join(", ")}`,
        "INVALID_TASK_PRIORITY",
        [
          "Use one of the valid priorities: \"Show-stopper\", \"Critical\", \"Major\", or \"Normal\"",
          "Check the spelling and capitalization (e.g., \"Critical\" not \"critical\")",
          "Omit the priority field to use the project's default priority",
          "Example: priority: \"Critical\" or priority: \"Normal\""
        ],
        {
          taskIndex: index,
          taskSummary: task.summary,
          invalidPriority: task.priority,
          validPriorities,
        }
      );
    }
  });

  return result;
}

/**
 * Validate dependency references
 */
export function validateDependencyReferences(
  tasks: TaskHierarchyItem[]
): ValidationResult {
  const result = createValidResult();
  const taskRefs = new Set<string>();

  // Collect all valid task references
  tasks.forEach((task, index) => {
    taskRefs.add(task.summary);
    taskRefs.add(index.toString());
  });

  // Validate each dependency reference
  tasks.forEach((task, index) => {
    if (task.dependencies) {
      for (const dep of task.dependencies) {
        if (!taskRefs.has(dep)) {
          // Build helpful examples showing both summary and position number format
          const validRefs: string[] = [];
          tasks.forEach((t, i) => {
            if (i !== index) {
              validRefs.push(`"${t.summary}" or "${i}"`);
            }
          });
          
          const exampleText = validRefs.length > 0 
            ? `\n\nValid dependency references in this batch:\n${validRefs.slice(0, 3).map(ref => `  - ${ref}`).join('\n')}`
            : '\n\nNo other tasks available for dependencies.';
          
          addError(
            result,
            "dependencies",
            `Invalid dependency reference '${dep}' in task '${task.summary}' (task #${index + 1} in the array). Dependencies must reference other tasks in THIS batch (NOT YouTrack issue IDs like 'RWA-1').${exampleText}\n\nNote: Dependencies require project-specific custom fields, unlike parent-child relationships which are native to YouTrack.`,
            "INVALID_DEPENDENCY_REFERENCE",
            [
              "Dependency references are resolved WITHIN this batch - you cannot reference existing YouTrack issues",
              "Use the exact summary of another task (e.g., dependencies: [\"Setup Database\"])",
              "Or use the position number starting from 0 (e.g., dependencies: [\"0\", \"1\"] for 1st and 2nd tasks)",
              "Do NOT use YouTrack issue IDs like 'RWA-1' or 'TH-123' - those don't exist yet during batch creation",
              "Check for typos - references must match exactly",
              "A task cannot depend on itself",
              "Verify your project has dependency custom fields configured"
            ],
            {
              taskIndex: index,
              taskSummary: task.summary,
              invalidDependency: dep,
              availableDependencies: tasks
                .map((t, i) => ({ summary: t.summary, index: i }))
                .filter((_, i) => i !== index),
            }
          );
        }
      }
    }
  });

  return result;
}

/**
 * Validate no circular references in hierarchy
 */
export function validateNoCircularReferences(
  tasks: TaskHierarchyItem[]
): ValidationResult {
  const result = createValidResult();

  tasks.forEach((task, index) => {
    // Check self-referencing parent
    if (task.parent === task.summary || task.parent === index.toString()) {
      addError(
        result,
        "parent",
        `Task '${task.summary}' (index ${index}) cannot be its own parent. YouTrack's native hierarchy system requires parent-child relationships to form a tree structure, not circular references.`,
        "CIRCULAR_PARENT_REFERENCE",
        [
          "Remove the parent field from this task to make it a top-level task",
          "Reference a different task as the parent",
          "Ensure parent references point to other tasks, not the task itself",
          "Example: If task at index 2 needs a parent, use parent: \"0\" or parent: \"1\""
        ],
        {
          taskIndex: index,
          taskSummary: task.summary,
          selfReference: task.parent
        }
      );
    }

    // Check self-referencing dependencies
    if (
      task.dependencies?.includes(task.summary) ||
      task.dependencies?.includes(index.toString())
    ) {
      addError(
        result,
        "dependencies",
        `Task '${task.summary}' (index ${index}) cannot depend on itself. A task cannot be blocked by itself.`,
        "CIRCULAR_DEPENDENCY_REFERENCE",
        [
          "Remove the self-reference from the dependencies array",
          "Reference different tasks as dependencies",
          "Dependencies should represent tasks that must be completed before this one",
          "Example: dependencies: [\"0\", \"Setup Database\"] (referencing other tasks)"
        ],
        {
          taskIndex: index,
          taskSummary: task.summary,
          selfReferences: task.dependencies?.filter(
            dep => dep === task.summary || dep === index.toString()
          )
        }
      );
    }
  });

  return result;
}

/**
 * Convert validation result to MCPError if validation failed
 * Throws MCPError with structured error information
 */
export function throwIfInvalid(validation: ValidationResult): void {
  if (!validation.isValid && validation.errors.length > 0) {
    const firstError = validation.errors[0];
    throw new MCPError(
      firstError.message,
      ErrorType.VALIDATION_ERROR,
      {
        code: firstError.code,
        details: {
          ...firstError.details,
          allErrors: validation.errors,
          warnings: validation.warnings,
        },
        suggestions: firstError.suggestions,
      }
    );
  }
}
