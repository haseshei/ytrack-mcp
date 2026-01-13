// Tool registration and exports

import { toolRegistry } from "./registry.js";

// Import tool definitions from subdirectories (this registers them)
import "./issues/create-issue.js";
import "./issues/bulk-create-issues.js";
import "./issues/link-issues.js";
import "./issues/create-issues-with-hierarchy.js";
import "./issues/search-issues.js";
import "./issues/get-issue.js";
import "./issues/update-issue.js";
import "./issues/bulk-update-issues.js";
import "./issues/manage-comments.js";
import "./issues/get-attachments.js";
import "./projects/manage-projects.js";
import "./workflow/change-issue-state.js";
import "./time-tracking/manage-work-items.js";
import "./users/get-current-user.js";
import "./articles/manage-articles.js";
import "./articles/link-articles.js";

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