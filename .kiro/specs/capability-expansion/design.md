# Design Document

## Overview

This design transforms the YouTrack MCP server from a basic issue management tool into a comprehensive LLM-driven development platform. By adding project creation, knowledge base management, and development artifact integration capabilities, we enable AI assistants to create persistent, actionable development workspaces directly from planning conversations. This fundamentally changes how solo developers approach project planning, making LLM sessions permanent and replicable.

## Architecture

### Enhanced MCP Tool Architecture

The expanded server consolidates functionality into 15 strategic tools, reducing complexity while adding powerful LLM-driven capabilities:

```
┌─────────────────────────────────────────────────────────┐
│                 Enhanced MCP Tool Layer                 │
│                    (15 Total Tools)                     │
├─────────────────────────────────────────────────────────┤
│  Core Operations (7)    │     LLM-Driven Extensions (8) │
│  ┌─────────────────┐    │  ┌─────────────────────────┐  │
│  │ searchIssues    │    │  │ manageProjects          │  │
│  │ getIssue        │    │  │ manageIssues (enhanced) │  │
│  │ updateIssue     │    │  │ manageKnowledgeBase     │  │
│  │ changeIssueState│    │  │ manageTemplates         │  │
│  │ manageWorkItems │    │  │ linkArtifacts           │  │
│  │ manageComments  │    │  │ manageProjectTracking   │  │
│  │ getAttachments  │    │  │ manageWebhooks          │  │
│  │ getCurrentUser  │    │  │ analyzeProjects         │  │
│  └─────────────────┘    │  └─────────────────────────┘  │
├─────────────────────────────────────────────────────────┤
│              Existing Multi-Transport Layer             │
│         (Stdio for Kiro + HTTP for ChatGPT)            │
├─────────────────────────────────────────────────────────┤
│                YouTrack API Layer                       │
│  ┌─────────────────┐    ┌─────────────────────────────┐ │
│  │ Existing APIs   │    │ New API Integrations        │ │
│  │ - Issues        │    │ - Projects API              │ │
│  │ - Comments      │    │ - Knowledge Base API        │ │
│  │ - Time Tracking │    │ - Admin API                 │ │
│  │ - Attachments   │    │ - Webhooks API              │ │
│  └─────────────────┘    └─────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

**Consolidation Strategy:**
- **Project Operations**: `listProjects` + `getProject` + `createProject` → `manageProjects`
- **Issue Creation**: `createIssue` + bulk task creation → Enhanced `manageIssues`
- **Comments**: `getComments` + `addComment` → `manageComments`
- **Knowledge Base**: All article operations → `manageKnowledgeBase`
- **Templates**: Project + task templates → `manageTemplates`
- **Tracking**: Milestones + analytics → `manageProjectTracking`
- **Integration**: Webhooks + pipeline triggers → `manageWebhooks`

### LLM-Driven Workflow Integration

The design enables this transformative workflow:

1. **Planning Phase**: LLM discusses project with developer
2. **Project Creation**: LLM creates YouTrack project with proper configuration
3. **Documentation**: LLM stores specs/designs as knowledge base articles
4. **Task Breakdown**: LLM creates structured task hierarchy from planning
5. **Artifact Linking**: LLM connects Git repos, builds, and resources
6. **Execution Tracking**: Developer works through tasks with LLM assistance
7. **Progress Monitoring**: LLM tracks milestones against original plan
8. **Pattern Learning**: System captures successful patterns for future use

## Components and Interfaces

### Project Management Interface

```typescript
interface ProjectCreationOptions {
  name: string;                    // Human-readable project name
  key: string;                     // Short project identifier (e.g., "MYPROJ")
  description?: string;            // Project description
  template?: 'scrum' | 'kanban' | 'basic'; // Project template with Agile support
  workflow?: string;               // Workflow configuration
  visibility?: 'private' | 'public'; // Project visibility
  lead: string;                    // Project lead user (required by YouTrack)
  createAgileBoard?: boolean;      // Whether to create Agile board automatically
}

interface ProjectCreationResult {
  id: string;                      // YouTrack project ID
  key: string;                     // Project key
  url: string;                     // Direct project URL
  status: 'created' | 'exists';    // Creation status
  agileConfiguration: {
    isAgileEnabled: boolean;       // Whether Agile features are available
    availableIssueTypes: string[]; // Available issue types (Epic, Story, Task, Bug)
    hasParentChildFields: boolean; // Whether parent-child relationships are configured
    hasDependencyFields: boolean;  // Whether dependency fields are available
    boardUrl?: string;             // Agile board URL if created
  };
  initialTasks?: string[];         // IDs of any initial tasks created
}
```

### Knowledge Base Interface

```typescript
interface KnowledgeBaseArticle {
  title: string;                   // Article title
  content: string;                 // Markdown content
  project?: string;                // Associated project key
  tags?: string[];                 // Article tags
  type?: 'spec' | 'design' | 'requirements' | 'notes'; // Article type
  linkedTasks?: string[];          // Related task IDs
}

interface ArticleCreationResult {
  id: string;                      // Article ID
  url: string;                     // Direct article URL
  version: number;                 // Initial version number
  project?: string;                // Associated project
}
```

### Project Capability Assessment Interface

```typescript
interface ProjectCapabilities {
  projectKey: string;              // Project identifier
  isAgileEnabled: boolean;         // Whether Agile features are configured
  availableIssueTypes: string[];   // Available issue types in project
  customFields: {
    parentChild: string[];         // Available parent-child field names
    dependencies: string[];        // Available dependency field names
    estimation: string[];          // Available estimation field names
  };
  workflows: {
    states: string[];              // Available workflow states
    transitions: Record<string, string[]>; // Available state transitions
  };
  agileBoards: Array<{
    id: string;                    // Board ID
    name: string;                  // Board name
    type: 'scrum' | 'kanban';      // Board type
    url: string;                   // Board URL
  }>;
  recommendations?: string[];      // Configuration recommendations if Agile not fully set up
}
```

### Task Hierarchy Interface

```typescript
interface TaskHierarchyItem {
  summary: string;                 // Task title
  description?: string;            // Detailed description
  type: 'Epic' | 'Story' | 'Task' | 'Bug'; // Issue type
  priority?: 'Critical' | 'High' | 'Normal' | 'Low'; // Priority level
  estimate?: number;               // Time estimate in hours
  parent?: string;                 // Parent task ID for hierarchy
  dependencies?: string[];         // Dependent task IDs
  tags?: string[];                 // Task tags
}

interface BulkTaskCreationOptions {
  project: string;                 // Target project key
  tasks: TaskHierarchyItem[];      // Task hierarchy to create
  assignee?: string;               // Default assignee
  milestone?: string;              // Associated milestone
  validateAgileConfig?: boolean;   // Whether to validate Agile configuration first (default: true)
  fallbackToBasicTasks?: boolean;  // Whether to create basic Tasks if Agile types unavailable (default: true)
}

interface BulkTaskCreationResult {
  created: Array<{
    id: string;                    // Created task ID
    summary: string;               // Task summary
    url: string;                   // Direct task URL
    actualType: string;            // Actual issue type created (may differ from requested)
  }>;
  failed: Array<{
    summary: string;               // Failed task summary
    error: string;                 // Error message
  }>;
  hierarchy: Record<string, string[]>; // Parent-child relationships created
  configurationIssues: {
    missingIssueTypes: string[];   // Requested types not available in project
    missingFields: string[];       // Required fields not configured
    fallbacksApplied: Array<{      // Types that were converted to fallbacks
      requested: string;
      actual: string;
      reason: string;
    }>;
  };
  projectCapabilities: ProjectCapabilities; // Project configuration details
}
```

### Template System Interface

```typescript
interface ProjectTemplate {
  name: string;                    // Template name
  description: string;             // Template description
  structure: {
    workflow?: string;             // Workflow configuration
    initialTasks?: TaskHierarchyItem[]; // Default task structure
    articles?: KnowledgeBaseArticle[]; // Default documentation
    milestones?: string[];         // Default milestones
  };
  variables?: Array<{
    name: string;                  // Variable name
    description: string;           // Variable description
    default?: string;              // Default value
    required: boolean;             // Whether required
  }>;
}

interface TaskTemplate {
  name: string;                    // Template name
  description: string;             // Template description
  taskStructure: TaskHierarchyItem[]; // Task pattern
  applicableTypes?: string[];      // Applicable project types
  successMetrics?: string[];       // Success indicators
}
```

### Artifact Integration Interface

```typescript
interface DevelopmentArtifact {
  type: 'git' | 'build' | 'deployment' | 'documentation' | 'design';
  url: string;                     // Artifact URL/path
  name: string;                    // Human-readable name
  description?: string;            // Artifact description
  status?: 'active' | 'archived' | 'deprecated'; // Artifact status
}

interface ArtifactLinkingOptions {
  target: string;                  // Project or task ID
  artifacts: DevelopmentArtifact[]; // Artifacts to link
  linkType: 'project' | 'task';   // Link target type
}
```

### Milestone Management Interface

```typescript
interface MilestoneDefinition {
  name: string;                    // Milestone name
  description?: string;            // Milestone description
  dueDate?: string;                // Target completion date
  deliverables: string[];          // Associated task IDs
  dependencies?: string[];         // Prerequisite milestones
  successCriteria?: string[];      // Completion criteria
}

interface MilestoneProgress {
  id: string;                      // Milestone ID
  name: string;                    // Milestone name
  completionPercentage: number;    // Progress percentage
  tasksCompleted: number;          // Completed tasks
  tasksTotal: number;              // Total tasks
  onTrack: boolean;                // Whether on schedule
  estimatedCompletion?: string;    // Projected completion date
}
```

## Data Models

### Consolidated Tool Definitions

#### 1. manageProjects Tool (Consolidates: listProjects, getProject, createProject)

```typescript
{
  name: "manageProjects",
  title: "Manage YouTrack Projects",
  description: "Create, retrieve, and list YouTrack projects with Agile template support and capability assessment",
  inputSchema: {
    type: "object",
    properties: {
      action: { 
        type: "string", 
        enum: ["list", "get", "create", "assessCapabilities"],
        required: true
      },
      // For 'get' and 'assessCapabilities' actions
      projectKey: { type: "string" },
      includeStates: { type: "boolean" },
      includeMembers: { type: "boolean" },
      includeVersions: { type: "boolean" },
      includeStats: { type: "boolean" },
      includeAgileConfig: { type: "boolean" },
      // For 'create' action
      name: { type: "string", minLength: 1, maxLength: 100 },
      key: { type: "string", pattern: "^[A-Z][A-Z0-9]*$", maxLength: 10 },
      description: { type: "string", maxLength: 1000 },
      template: { type: "string", enum: ["scrum", "kanban", "basic"] },
      lead: { type: "string", required: true }, // Required by YouTrack
      workflow: { type: "string" },
      visibility: { type: "string", enum: ["private", "public"] },
      createAgileBoard: { type: "boolean", default: true }
    },
    required: ["action"]
  }
}
```

#### 2. manageIssues Tool (Enhanced: createIssue + bulk task creation)

```typescript
{
  name: "manageIssues",
  title: "Manage Issues and Task Hierarchies",
  description: "Create single issues or structured task hierarchies with parent-child relationships",
  inputSchema: {
    type: "object",
    properties: {
      action: { 
        type: "string", 
        enum: ["create", "createHierarchy"],
        required: true
      },
      project: { type: "string", required: true },
      // For single issue creation
      summary: { type: "string", minLength: 3, maxLength: 255 },
      description: { type: "string", maxLength: 10000 },
      type: { type: "string", enum: ["Epic", "Story", "Task", "Bug"] },
      // For hierarchy creation
      tasks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            summary: { type: "string", minLength: 1 },
            description: { type: "string" },
            type: { type: "string", enum: ["Epic", "Story", "Task", "Bug"] },
            priority: { type: "string", enum: ["Critical", "High", "Normal", "Low"] },
            estimate: { type: "number", minimum: 0 },
            parent: { type: "string" },
            dependencies: { type: "array", items: { type: "string" } }
          },
          required: ["summary", "type"]
        }
      }
    },
    required: ["action", "project"]
  }
}
```

#### 3. manageComments Tool (Consolidates: getComments, addComment)

```typescript
{
  name: "manageComments",
  title: "Manage Issue Comments",
  description: "Get and add comments for YouTrack issues",
  inputSchema: {
    type: "object",
    properties: {
      action: { 
        type: "string", 
        enum: ["get", "add"],
        required: true
      },
      issueId: { type: "string", required: true },
      // For 'add' action
      text: { type: "string", minLength: 1, maxLength: 5000 }
    },
    required: ["action", "issueId"]
  }
}
```

#### 4. manageKnowledgeBase Tool

```typescript
{
  name: "manageKnowledgeBase",
  title: "Manage Knowledge Base Articles",
  description: "Create, update, and retrieve knowledge base articles for project documentation",
  inputSchema: {
    type: "object",
    properties: {
      action: { 
        type: "string", 
        enum: ["create", "update", "get", "search"],
        required: true
      },
      // For create/update
      title: { type: "string", minLength: 1, maxLength: 200 },
      content: { type: "string", minLength: 1 },
      project: { type: "string" },
      type: { type: "string", enum: ["spec", "design", "requirements", "notes"] },
      tags: { type: "array", items: { type: "string" } },
      linkedTasks: { type: "array", items: { type: "string" } },
      // For get/update
      articleId: { type: "string" },
      // For search
      query: { type: "string" },
      projectFilter: { type: "string" }
    },
    required: ["action"]
  }
}
```

#### 5. manageTemplates Tool

```typescript
{
  name: "manageTemplates",
  title: "Manage Project and Task Templates",
  description: "Create and apply reusable templates for projects and task patterns",
  inputSchema: {
    type: "object",
    properties: {
      action: { 
        type: "string", 
        enum: ["createProject", "createTask", "apply", "list"],
        required: true
      },
      templateType: { type: "string", enum: ["project", "task"] },
      name: { type: "string", minLength: 1 },
      description: { type: "string" },
      // For project templates
      sourceProject: { type: "string" },
      includeStructure: { type: "boolean", default: true },
      includeTasks: { type: "boolean", default: true },
      includeArticles: { type: "boolean", default: true },
      // For task templates
      taskStructure: { type: "array" },
      // For apply
      templateId: { type: "string" },
      targetProject: { type: "string" },
      variables: { type: "object" }
    },
    required: ["action"]
  }
}
```

#### 6. linkArtifacts Tool (Unchanged)

```typescript
{
  name: "linkArtifacts",
  title: "Link Development Artifacts",
  description: "Link Git repos, builds, and resources to projects or tasks",
  inputSchema: {
    type: "object",
    properties: {
      target: { type: "string", required: true },
      linkType: { type: "string", enum: ["project", "task"], required: true },
      artifacts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["git", "build", "deployment", "documentation", "design"] },
            url: { type: "string", format: "uri" },
            name: { type: "string" },
            description: { type: "string" }
          },
          required: ["type", "url", "name"]
        }
      }
    },
    required: ["target", "linkType", "artifacts"]
  }
}
```

#### 7. manageProjectTracking Tool (Consolidates: milestones + progress + analytics)

```typescript
{
  name: "manageProjectTracking",
  title: "Manage Project Tracking and Analytics",
  description: "Create milestones, track progress, and analyze project patterns",
  inputSchema: {
    type: "object",
    properties: {
      action: { 
        type: "string", 
        enum: ["createMilestone", "getProgress", "analyze"],
        required: true
      },
      project: { type: "string", required: true },
      // For milestone creation
      name: { type: "string", minLength: 1 },
      dueDate: { type: "string", format: "date" },
      deliverables: { type: "array", items: { type: "string" } },
      dependencies: { type: "array", items: { type: "string" } },
      // For progress tracking
      milestoneId: { type: "string" },
      // For analysis
      analysisType: { 
        type: "string", 
        enum: ["completion", "estimation", "patterns", "bottlenecks"],
        default: "completion"
      },
      timeframe: { type: "string", enum: ["week", "month", "quarter", "all"] }
    },
    required: ["action", "project"]
  }
}
```

#### 8. manageWebhooks Tool (New: webhook and pipeline integration)

```typescript
{
  name: "manageWebhooks",
  title: "Manage Webhooks and Pipeline Integration",
  description: "Configure webhooks and external integrations for automated workflows",
  inputSchema: {
    type: "object",
    properties: {
      action: { 
        type: "string", 
        enum: ["create", "update", "delete", "list", "test"],
        required: true
      },
      webhookId: { type: "string" },
      name: { type: "string" },
      url: { type: "string", format: "uri" },
      events: { type: "array", items: { type: "string" } },
      project: { type: "string" },
      conditions: { type: "object" },
      headers: { type: "object" },
      active: { type: "boolean", default: true }
    },
    required: ["action"]
  }
}
```

## Error Handling

### Project Creation Validation

- Validate project keys against YouTrack naming conventions
- Check for existing projects with same key
- Verify user permissions for project creation
- Handle template application failures gracefully

### Knowledge Base Integration

- Validate markdown content and formatting
- Check article title uniqueness within projects
- Handle article linking failures to tasks/projects
- Provide clear error messages for content validation

### Task Hierarchy Validation

- Validate parent-child relationships for cycles
- Check task type compatibility with project workflows
- Verify assignee existence and permissions
- Handle partial creation failures with detailed reporting

### Artifact Linking Validation

- Validate URL accessibility and format
- Check artifact type compatibility with targets
- Handle authentication requirements for external resources
- Provide status validation for linked artifacts

## Testing Strategy

### Integration Testing

1. **End-to-End Workflow Tests**: Complete LLM-driven project creation flow
2. **Knowledge Base Integration**: Article creation, linking, and retrieval
3. **Task Hierarchy Creation**: Complex parent-child relationships and dependencies
4. **Template System**: Template creation, application, and customization
5. **Artifact Integration**: Multi-type artifact linking and validation
6. **Milestone Tracking**: Progress calculation and reporting accuracy

### API Compatibility Testing

1. **YouTrack API Integration**: Verify compatibility with YouTrack REST API
2. **Permission Handling**: Test various user permission scenarios
3. **Error Response Handling**: Comprehensive error scenario coverage
4. **Performance Testing**: Bulk operations and large hierarchy creation

### LLM Integration Testing

1. **ChatGPT Workflow**: Test complete project creation via ChatGPT
2. **Kiro Integration**: Verify stdio transport functionality
3. **Response Format Validation**: Ensure MCP compliance for all new tools
4. **Structured Content**: Validate ChatGPT-optimized response formats

## Implementation Phases

### Phase 1: Project Management Consolidation (Weeks 1-2)
- Implement `manageProjects` tool consolidating list/get/create operations
- Add project template system foundation
- Create project validation and error handling

### Phase 2: Enhanced Issue Management (Weeks 3-4)
- Implement enhanced `manageIssues` tool with single and bulk creation
- Add task hierarchy support with parent-child relationships
- Consolidate `manageComments` tool for comment operations

### Phase 3: Knowledge Base System (Weeks 5-6)
- Implement `manageKnowledgeBase` tool for article lifecycle
- Add article linking to projects and tasks
- Create article versioning and search functionality

### Phase 4: Template System (Weeks 7-8)
- Implement `manageTemplates` tool for project and task templates
- Add template application and customization
- Create template sharing and reuse functionality

### Phase 5: Artifact and Tracking Integration (Weeks 9-10)
- Implement `linkArtifacts` tool for development resources
- Implement `manageProjectTracking` for milestones and analytics
- Add progress tracking and pattern analysis

### Phase 6: Webhook and Pipeline Integration (Weeks 11-12)
- Implement `manageWebhooks` tool for external integrations
- Add pipeline trigger functionality
- Create integration status tracking and error handling

### Phase 7: Integration and Polish (Weeks 13-14)
- Comprehensive testing with real LLM workflows
- Performance optimization for consolidated tools
- Documentation and example creation for all 15 tools

## Benefits

### For Solo Developers
- **Persistent Planning**: LLM conversations become permanent project workspaces
- **Structured Execution**: High-level ideas automatically become actionable task lists
- **Knowledge Retention**: Specifications and designs are permanently stored and searchable
- **Pattern Reuse**: Successful project structures become reusable templates

### For LLM Integration
- **Actionable Output**: Planning sessions result in concrete project artifacts
- **Context Persistence**: Project context is maintained across multiple LLM sessions
- **Workflow Integration**: Natural progression from planning to execution tracking
- **Learning Capability**: System learns from successful patterns for future recommendations

### For Development Process
- **Reduced Friction**: Seamless transition from idea to implementation
- **Better Documentation**: Automatic capture of design decisions and rationale
- **Progress Tracking**: Clear visibility into project advancement against original plans
- **Continuous Improvement**: Analytics drive better future project planning

## Summary

This design consolidates the YouTrack MCP server into **15 strategic tools** that enable transformative LLM-driven development workflows:

**8 New Consolidated Tools:**
1. **manageProjects** - Unified project creation, retrieval, and listing
2. **manageIssues** - Enhanced issue creation with bulk task hierarchy support  
3. **manageComments** - Consolidated comment operations (get/add)
4. **manageKnowledgeBase** - Complete article lifecycle management
5. **manageTemplates** - Project and task template system
6. **linkArtifacts** - Connect Git repos, builds, and resources
7. **manageProjectTracking** - Milestones, progress, and analytics
8. **manageWebhooks** - Pipeline integration and automation

**7 Existing Core Tools:**
- searchIssues, getIssue, updateIssue, changeIssueState, manageWorkItems, getAttachments, getCurrentUser

**Key Benefits:**
- **Consolidation**: Reduces from 20 potential tools to 15 through smart action-based design
- **LLM Integration**: Enables persistent project creation and management from AI conversations
- **Workflow Transformation**: Planning → Project Creation → Documentation → Task Breakdown → Execution
- **Template System**: Reusable patterns for consistent project structures
- **Analytics**: Learning from project outcomes to improve future planning