import { describe, it, expect, beforeAll } from "vitest";
import { toolRegistry } from "../../src/tools/registry.js";
import "../../src/tools/index.js";

describe("Refactored Tools - Tool Discovery", () => {
  it("should register manageIssues tool", () => {
    const tool = toolRegistry.getTool("manageIssues");
    expect(tool).toBeDefined();
    expect(tool?.name).toBe("manageIssues");
    expect(tool?.category).toBe("issues");
  });

  it("should register bulkIssues tool", () => {
    const tool = toolRegistry.getTool("bulkIssues");
    expect(tool).toBeDefined();
    expect(tool?.name).toBe("bulkIssues");
    expect(tool?.category).toBe("issues");
  });

  it("should register all 6 consolidated tools", () => {
    const expectedTools = [
      "manageIssues",
      "bulkIssues",
      "manageComments",
      "manageProjects",
      "manageArticles",
      "manageWorkItems",
    ];

    expectedTools.forEach(toolName => {
      const tool = toolRegistry.getTool(toolName);
      expect(tool, `Tool ${toolName} should be registered`).toBeDefined();
    });
  });

  it("should NOT register legacy tools that have been consolidated", () => {
    const legacyTools = [
      "createIssue",
      "getIssue",
      "updateIssue",
      "searchIssues",
      "linkIssues",
      "changeIssueState",
      "getAttachments",
      "bulkCreateIssues",
      "bulkUpdateIssues",
      "createIssuesWithHierarchy",
      "getCurrentUser",
      "linkArticles",
    ];

    legacyTools.forEach(toolName => {
      const tool = toolRegistry.getTool(toolName);
      expect(tool, `Legacy tool ${toolName} should NOT be registered`).toBeUndefined();
    });
  });

  it("should organize tools by category", () => {
    const tools = toolRegistry.getAllTools();
    const categories = new Set(tools.map(t => t.category));

    expect(categories.has("issues")).toBe(true);
    expect(categories.has("projects")).toBe(true);
    expect(categories.has("time-tracking")).toBe(true);
    expect(categories.has("articles")).toBe(true);
  });
});

describe("Refactored Tools - manageIssues", () => {
  let manageIssuesTool: any;

  beforeAll(() => {
    manageIssuesTool = toolRegistry.getTool("manageIssues");
  });

  it("should have action parameter with expected actions", () => {
    const params = manageIssuesTool?.params || {};
    expect(params).toHaveProperty("action");
    expect(params.action.enum).toContain("create");
    expect(params.action.enum).toContain("get");
    expect(params.action.enum).toContain("update");
    expect(params.action.enum).toContain("search");
    expect(params.action.enum).toContain("link");
    expect(params.action.enum).toContain("getAttachments");
  });

  it("should have parameters for create action", () => {
    const params = manageIssuesTool?.params || {};
    expect(params).toHaveProperty("project");
    expect(params).toHaveProperty("summary");
    expect(params).toHaveProperty("description");
    expect(params).toHaveProperty("type");
    expect(params).toHaveProperty("priority");
    expect(params).toHaveProperty("assignee");
    expect(params).toHaveProperty("state");
    expect(params).toHaveProperty("tags");
  });

  it("should have parameters for search action", () => {
    const params = manageIssuesTool?.params || {};
    expect(params).toHaveProperty("query");
    expect(params).toHaveProperty("limit");
    expect(params).toHaveProperty("recent");
    expect(params).toHaveProperty("unresolved");
    expect(params).toHaveProperty("overdue");
  });

  it("should have parameters for update (state/assignee shortcuts)", () => {
    const params = manageIssuesTool?.params || {};
    expect(params).toHaveProperty("id");
    expect(params).toHaveProperty("fields");
    expect(params).toHaveProperty("state");
    expect(params).toHaveProperty("assignee");
    expect(params).toHaveProperty("comment");
  });
});

describe("Refactored Tools - bulkIssues", () => {
  let bulkIssuesTool: any;

  beforeAll(() => {
    bulkIssuesTool = toolRegistry.getTool("bulkIssues");
  });

  it("should have action parameter with expected actions", () => {
    const params = bulkIssuesTool?.params || {};
    expect(params).toHaveProperty("action");
    expect(params.action.enum).toContain("create");
    expect(params.action.enum).toContain("createWithHierarchy");
    expect(params.action.enum).toContain("update");
  });

  it("should have project and issues parameters", () => {
    const params = bulkIssuesTool?.params || {};
    expect(params).toHaveProperty("project");
    expect(params).toHaveProperty("issues");
    expect(params.issues?.type).toBe("array");
    expect(params.issues?.items).toBeDefined();
  });

  it("should mention bulk operations in description", () => {
    const description = bulkIssuesTool?.description || "";
    expect(description.toLowerCase()).toContain("bulk");
  });

  it("should mention hierarchy support in description", () => {
    const description = bulkIssuesTool?.description || "";
    expect(description.toLowerCase()).toContain("hierarchy");
  });
});
