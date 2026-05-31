// Get issue details tool

import { registerTool } from "../registry.js";
import { getRepositoryContainer } from "../../ports/container.js";

registerTool(
  "getIssue",
  "Get complete details for a specific YouTrack issue by its ID. Returns issue fields, custom fields, links, and metadata. Use this when you need full information about a single issue.",
  "issues",
  {
    id: {
      type: "string",
      description: "Issue ID (e.g., 'TH-123').",
      required: true
    }
  },
  async ({ id }) => getRepositoryContainer().issues.get(id),
  {
    title: "Get Issue Details",
    annotations: { readOnlyHint: true }
  }
);
