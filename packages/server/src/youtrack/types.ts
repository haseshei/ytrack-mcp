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
  value: unknown;
  $type: string;
}

// Typed value shapes for custom field inputs (what callers provide)
export interface NamedFieldInput {
  name: string;
  $type?: string | undefined;
}

export interface UserFieldInput {
  login: string;
}

export interface PeriodFieldInput {
  minutes: number;
  $type?: string | undefined;
}

// NamedFieldInput[] covers multi-valued enum fields such as Tags
export type CustomFieldInputValue =
  | string
  | NamedFieldInput
  | UserFieldInput
  | PeriodFieldInput
  | NamedFieldInput[];

// Map of field name → input value; used by createIssue, updateIssue, and bulk updates
export type IssueFieldsInput = Record<string, CustomFieldInputValue>;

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

/**
 * YouTrack Tag entity
 */
export interface YouTrackTag {
  id: string;                    // Tag ID (e.g., "0-1")
  name: string;                  // Tag name (e.g., "documentation")
}

/**
 * YouTrack Article entity
 */
export interface YouTrackArticle {
  id: string;                    // Database ID (e.g., "226-0")
  idReadable: string;            // Human-readable ID (e.g., "NP-A-1")
  summary: string;               // Article title
  content?: string;              // Article body (markdown)
  project: {                     // Project containing the article
    id: string;
    shortName: string;
    name: string;
  };
  reporter?: {                   // Article creator
    login: string;
    fullName: string;
  };
  created: number;               // Creation timestamp (ms)
  updated: number;               // Last update timestamp (ms)
  updatedBy?: {                  // Last updater
    login: string;
    fullName: string;
  };
  hasStar: boolean;              // Whether current user starred the article
  visibility?: {                 // Access control
    permittedGroups?: Array<{ name: string }>;
    permittedUsers?: Array<{ login: string }>;
  };
  tags: string[];                // Article tags
  
  // Hierarchy fields
  parentArticle?: {              // Parent article (null for top-level)
    id: string;
    idReadable: string;
    summary: string;
  } | null;
  childArticles?: Array<{        // Direct child articles (sub-articles)
    id: string;
    idReadable: string;
    summary: string;
    hasChildren: boolean;
  }>;
  hasChildren: boolean;          // Whether article has child articles
  ordinal?: number;              // Position in tree
  
  // Computed fields
  hasContent: boolean;           // Whether article has content
  contentLength: number;         // Content length in characters
  isRecent: boolean;             // Updated within last 7 days
}

/**
 * Article creation input
 */
export interface ArticleCreateInput {
  projectKey: string;
  summary: string;
  content?: string | undefined;
  visibility?: {
    permittedGroups?: string[] | undefined;
    permittedUsers?: string[] | undefined;
  } | undefined;
  tags?: string[] | undefined;
  parentArticleId?: string | undefined;
}

/**
 * Article update input
 */
export interface ArticleUpdateInput {
  summary?: string;              // New title
  content?: string;              // New content
  visibility?: {                 // New visibility settings
    permittedGroups?: string[];
    permittedUsers?: string[];
  };
  tags?: string[];               // New tags
  parentArticleId?: string | null; // New parent article ID (null to make top-level)
}

export interface IssueActivity {
  id: string;
  timestamp: number;
  author?: { login: string; fullName?: string };
  field?: { id: string; name: string };
  added: unknown;
  removed: unknown;
  category?: { id: string };
}

// Bulk update types
export interface UniformBulkUpdate {
  issueIds: string[];
  fields: IssueFieldsInput;
}

export interface PerIssueBulkUpdate {
  updates: Array<{
    issueId: string;
    fields: IssueFieldsInput;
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
  dangerous?: boolean | undefined;
  params: Record<string, ToolParam>;
  handler: (...args: any[]) => Promise<any>;
}

export interface ToolCategory {
  name: string;
  description: string;
  tools: ToolDefinition[];
}