// Core YouTrack API types and interfaces

export interface YouTrackConfig {
  baseUrl: string;
  token: string;
}

export interface ApiResponse<T = any> {
  data: T;
  success: boolean;
  error?: string;
}

export interface YouTrackIssue {
  id: string;
  idReadable: string;
  summary: string;
  description?: string;
  updated: number;
  created?: number;
  project: {
    shortName: string;
    name?: string;
  };
  customFields?: CustomField[];
  links?: IssueLink[];
  assignee?: User;
  state?: string;
  isOverdue?: boolean;
  timeSpent?: number;
}

export interface IssueLink {
  direction: 'OUTWARD' | 'INWARD' | 'BOTH';
  linkType: {
    name: string;
  };
  issues: Array<{
    id: string;
    idReadable: string;
    summary: string;
  }>;
}

export interface CustomField {
  name: string;
  value: any;
  $type: string;
}

export interface User {
  login: string;
  fullName?: string;
  email?: string;
  $type: "User";
}

export interface Project {
  id: string;
  shortName: string;
  name: string;
  description?: string;
  $type: "Project";
}

export interface Comment {
  id: string;
  text: string;
  author: User;
  created: number;
  updated?: number;
  $type: "IssueComment";
}

export interface WorkItem {
  id: string;
  duration: { minutes: number };
  text?: string;
  date: string;
  author: User;
  type: { name: string };
  $type: "WorkItem";
}

export interface Attachment {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  url: string;
  author: User;
  created: number;
  $type: "IssueAttachment";
}

// Bulk update types
export interface UniformBulkUpdate {
  issueIds: string[];
  fields: Record<string, any>;
}

export interface PerIssueBulkUpdate {
  updates: Array<{
    issueId: string;
    fields: Record<string, any>;
  }>;
}

export type BulkUpdateInput = UniformBulkUpdate | PerIssueBulkUpdate;

export interface BulkUpdateResult {
  successful: Array<{
    issueId: string;
    issue?: YouTrackIssue;  // Optional for compact response format
  }>;
  failed: Array<{
    issueId: string;
    error: string;
  }>;
  summary: {
    total: number;
    succeeded: number;
    failed: number;
    duration?: number;      // Execution time in milliseconds
    batchCount?: number;    // Number of batches processed
  };
}

// Tool definition types
export interface ToolParam {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  description: string;
  required?: boolean;
  default?: any;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  enum?: any[];
  items?: { 
    type: string;
    properties?: Record<string, ToolParam>;
    required?: string[];
  };
  properties?: Record<string, ToolParam>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  category: string;
  dangerous?: boolean;
  params: Record<string, ToolParam>;
  handler: (...args: any[]) => Promise<any>;
}

export interface ToolCategory {
  name: string;
  description: string;
  tools: ToolDefinition[];
}