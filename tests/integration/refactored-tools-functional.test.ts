import { describe, it, expect, beforeAll } from "vitest";
import { toolRegistry } from "../../src/tools/registry.js";
import "../../src/tools/index.js";

// These tests require YT_BASE and YT_TOKEN environment variables
const hasYouTrackConfig = process.env.YT_BASE && process.env.YT_TOKEN;

describe.skipIf(!hasYouTrackConfig)("Functional Tests - createIssue", () => {
  let createIssueTool: any;
  let tools: any;

  beforeAll(() => {
    tools = toolRegistry.generateToolsObject();
    createIssueTool = tools.createIssue;
  });

  it("should create issue with minimal parameters", async () => {
    const result = await createIssueTool.handler({
      project: "MCPTEST",
      summary: "Test issue - minimal params"
    });

    expect(result.content).toBeDefined();
    expect(result.content[0].text).toContain("Issue MCPTEST-");
    expect(result.content[0].text).toContain("Test issue - minimal params");
  });

  it("should create issue with all optional parameters", async () => {
    const result = await createIssueTool.handler({
      project: "MCPTEST",
      summary: "Test issue - all params",
      description: "This is a test issue with all parameters",
      type: "Task"
    });

    expect(result.content).toBeDefined();
    expect(result.content[0].text).toContain("Issue MCPTEST-");
    expect(result.content[0].text).toContain("Test issue - all params");
    expect(result.structuredContent).toBeDefined();
  });
});

describe.skipIf(!hasYouTrackConfig)("Functional Tests - createTaskHierarchy", () => {
  let createHierarchyTool: any;
  let tools: any;

  beforeAll(() => {
    tools = toolRegistry.generateToolsObject();
    createHierarchyTool = tools.createTaskHierarchy;
  });

  it("should create simple hierarchy", async () => {
    const result = await createHierarchyTool.handler({
      project: "MCPTEST",
      tasks: [
        {
          summary: "Parent Task",
          type: "Task",
          description: "This is the parent task"
        },
        {
          summary: "Child Task 1",
          type: "Task",
          parent: "Parent Task"
        },
        {
          summary: "Child Task 2",
          type: "Task",
          parent: "0"
        }
      ]
    });

    expect(result.content).toBeDefined();
    expect(result.structuredContent?.created).toBeDefined();
    expect(result.structuredContent.created.length).toBeGreaterThanOrEqual(2);
    expect(result.structuredContent.summary?.totalTasks).toBe(3);
  });

  it("should create complex multi-level hierarchy", async () => {
    const result = await createHierarchyTool.handler({
      project: "MCPTEST",
      tasks: [
        {
          summary: "Level 1 Task",
          type: "Task",
          description: "Top level task"
        },
        {
          summary: "Level 2 Task A",
          type: "Task",
          parent: "Level 1 Task"
        },
        {
          summary: "Level 2 Task B",
          type: "Task",
          parent: "0"
        },
        {
          summary: "Level 3 Task A1",
          type: "Task",
          parent: "Level 2 Task A"
        },
        {
          summary: "Level 3 Task A2",
          type: "Task",
          parent: "1"
        },
        {
          summary: "Level 3 Task B1",
          type: "Task",
          parent: "Level 2 Task B"
        }
      ]
    });

    expect(result.content).toBeDefined();
    expect(result.structuredContent?.created).toBeDefined();
    expect(result.structuredContent.created.length).toBeGreaterThanOrEqual(5);
    expect(result.structuredContent.summary?.hierarchyLinks).toBeGreaterThan(0);
  });
});
