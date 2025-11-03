import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = process.env.RESOURCE_REPO || "/data/repo";
const DOCS_ROOT = process.env.RESOURCE_DOCS || "/data/docs";

function safeJoin(root: string, p: string) {
  const resolved = path.resolve(root, p.replace(/^\/+/, ""));
  if (!resolved.startsWith(path.resolve(root))) throw new Error("Path traversal blocked");
  return resolved;
}

export function listResource(kind: "repo" | "docs" | "ui", rel = "/") {
  if (kind === "ui") {
    // Return UI resource list
    return [
      { name: "metadata", type: "file" },
      { name: "capabilities", type: "file" }
    ];
  }
  
  const root = kind === "repo" ? REPO_ROOT : DOCS_ROOT;
  
  // Check if root directory exists
  if (!fs.existsSync(root)) {
    return []; // Return empty list if directory doesn't exist
  }
  
  try {
    const dir = safeJoin(root, rel);
    const ents = fs.readdirSync(dir, { withFileTypes: true });
    return ents.map(e => ({ name: e.name, type: e.isDirectory() ? "dir" : "file" }));
  } catch (e) {
    return []; // Return empty list on any error
  }
}

export function readResource(kind: "repo" | "docs" | "ui", rel: string) {
  if (kind === "ui") {
    // Handle UI resource requests
    switch (rel) {
      case "metadata":
        return JSON.stringify({
          name: "YouTrack MCP Server",
          version: "1.0.0",
          description: "MCP server for YouTrack integration"
        });
      case "capabilities":
        return JSON.stringify({
          features: ["issues", "projects", "time_tracking", "comments", "attachments"],
          endpoints: ["search", "create", "update", "delete"]
        });
      default:
        return JSON.stringify({ error: "Unknown UI resource" });
    }
  }
  
  const root = kind === "repo" ? REPO_ROOT : DOCS_ROOT;
  
  // Check if root directory exists
  if (!fs.existsSync(root)) {
    throw new Error(`Resource directory not found: ${root}`);
  }
  
  try {
    const file = safeJoin(root, rel);
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    throw new Error(`Failed to read resource: ${rel}`);
  }
}
