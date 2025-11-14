import { describe, it, expect, beforeAll } from "vitest";
import { toolRegistry } from "../../src/tools/registry.js";
import "../../src/tools/index.js";

describe("Refactored Tools - Tool Discovery", () => {
  it("should register createIssue tool", () => {
    const tool = toolRegistry.getTool("createIssue");
    expect(tool).toBeDefined();
    expect(tool?.name).toBe("createIssue");
    expect(tool?.category).toBe("issues");
  });

  it("should register createTaskHierarchy tool", () => {
    const tool = toolRegistry.getTool("createTaskHierarchy");
    expect(tool).toBeDefined();
    expect(tool?.name).toBe("createTaskHierarchy");
    expect(tool?.category).toBe("issues");
  });

  it("should register all moved tools", () => {
    const expectedTools = [
      "createIssue",
      "createTaskHierarchy",
      "searchIssues",
      "getIssue",
      "updateIssue",
      "manageComments",
      "getAttachments",
      "manageProjects",
      "changeIssueState",
      "manageWorkItems",
      "getCurrentUser"
    ];

    expectedTools.forEach(toolName => {
      const tool = toolRegistry.getTool(toolName);
      expect(tool, `Tool ${toolName} should be registered`).toBeDefined();
    });
  });

  it("should organize tools by category", () => {
    const tools = toolRegistry.getAllTools();
    const categories = new Set(tools.map(t => t.category));
    
    expect(categories.has("issues")).toBe(true);
    expect(categories.has("projects")).toBe(true);
    expect(categories.has("workflow")).toBe(true);
    expect(categories.has("time-tracking")).toBe(true);
    expect(categories.has("users")).toBe(true);
  });
});

describe("Refactored Tools - createIssue", () => {
  let createIssueTool: any;

  beforeAll(() => {
    createIssueTool = toolRegistry.getTool("createIssue");
  });

  it("should have correct schema for minimal parameters", () => {
    const requiredParams = Object.entries(createIssueTool?.params || {})
      .filter(([_, param]: [string, any]) => param.required !== false)
      .map(([name, _]) => name);
    
    expect(requiredParams).toContain("project");
    expect(requiredParams).toContain("summary");
  });

  it("should have optional parameters", () => {
    const params = createIssueTool?.params || {};
    expect(params).toHaveProperty("description");
    expect(params).toHaveProperty("type");
    expect(params).toHaveProperty("priority");
    expect(params).toHaveProperty("assignee");
    expect(params).toHaveProperty("state");
    expect(params).toHaveProperty("tags");
  });

  it("should NOT have action parameter", () => {
    const params = createIssueTool?.params || {};
    expect(params).not.toHaveProperty("action");
  });

  it("should have clear description mentioning single issue creation", () => {
    const description = createIssueTool?.description || "";
    expect(description.toLowerCase()).toContain("single");
  });
});

describe("Refactored Tools - createTaskHierarchy", () => {
  let createHierarchyTool: any;

  beforeAll(() => {
    createHierarchyTool = toolRegistry.getTool("createTaskHierarchy");
  });

  it("should have correct schema for hierarchy parameters", () => {
    const requiredParams = Object.entries(createHierarchyTool?.params || {})
      .filter(([_, param]: [string, any]) => param.required !== false)
      .map(([name, _]) => name);
    
    expect(requiredParams).toContain("project");
    expect(requiredParams).toContain("tasks");
  });

  it("should have tasks array schema", () => {
    const params = createHierarchyTool?.params || {};
    expect(params.tasks?.type).toBe("array");
    expect(params.tasks?.items).toBeDefined();
  });

  it("should explain native hierarchy in description", () => {
    const description = createHierarchyTool?.description || "";
    expect(description.toLowerCase()).toContain("hierarchy");
    expect(description.toLowerCase()).toContain("native");
  });

  it("should clarify parent-child relationships", () => {
    const description = createHierarchyTool?.description || "";
    expect(description.toLowerCase()).toContain("parent");
  });
});
