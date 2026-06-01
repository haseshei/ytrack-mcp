// Tool registration and exports

import { toolRegistry } from "./registry.js";

// Import tool definitions from subdirectories (this registers them)
// Consolidated tools (active)
import "./issues/manage-issues.js";
import "./issues/bulk-issues.js";
import "./issues/manage-comments.js";
import "./projects/manage-projects.js";
import "./time-tracking/manage-work-items.js";
import "./articles/manage-articles.js";

// Legacy tool files intentionally NOT imported:
//   create-issue, get-issue, update-issue, search-issues, link-issues,
//   change-issue-state, get-attachments  → replaced by manage-issues
//   bulk-create-issues, bulk-update-issues, create-issues-with-hierarchy → replaced by bulk-issues
//   get-current-user  → absorbed into manageProjects (action: 'currentUser')
//   link-articles     → absorbed into manageArticles (actions: 'setParent', 'removeParent')

// Export the registry and utilities
export { toolRegistry, registerTool } from "./registry.js";

// Export pre-configured objects for the MCP server
export function getToolsObject() {
  return toolRegistry.generateToolsObject();
}

export function getMcpSchemas() {
  return toolRegistry.generateMcpSchemas();
}

export function getAllTools() {
  return toolRegistry.getAllTools();
}

export function getToolsByCategory(category: string) {
  return toolRegistry.getToolsByCategory(category);
}