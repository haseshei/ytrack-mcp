// Tool registration and exports

import { toolRegistry } from "./registry.js";

// Import consolidated tool definitions (this registers them)
import "./consolidated-tools.js";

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