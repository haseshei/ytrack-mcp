// Main YouTrack module exports

// Core infrastructure
export * from "./types.js";
export * from "./client.js";
export * from "./query-builder.js";
export * from "./retry.js";

// API modules
export * as Issues from "./issues.js";
export * as Workflow from "./workflow.js";
export * as Comments from "./comments.js";
export * as Projects from "./projects.js";
export * as Users from "./users.js";
export * as TimeTracking from "./time-tracking.js";
export * as Attachments from "./attachments.js";
export * as BulkOperations from "./bulk-operations.js";
export * as IssueLinks from "./issue-links.js";

// Re-export client for convenience
export { getYouTrackClient } from "./client.js";