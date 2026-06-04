import { describe, it, expect } from "vitest";
import { pagedResult, paginated } from "../../src/tools/pagination.js";

// ── pagedResult ────────────────────────────────────────────────────────────

describe("pagedResult", () => {
  it("returns all items when count is below limit", () => {
    const items = [1, 2, 3];
    const result = pagedResult("issues", items, 10);
    expect(result.issues).toEqual([1, 2, 3]);
    expect(result.returned).toBe(3);
    expect(result.hasMore).toBe(false);
  });

  it("returns all items when count equals limit exactly", () => {
    const items = [1, 2, 3];
    const result = pagedResult("issues", items, 3);
    expect(result.issues).toEqual([1, 2, 3]);
    expect(result.returned).toBe(3);
    expect(result.hasMore).toBe(false);
  });

  it("slices and sets hasMore when over-fetched array has limit+1 items", () => {
    const items = [1, 2, 3, 4]; // fetched 4, limit is 3
    const result = pagedResult("issues", items, 3);
    expect(result.issues).toEqual([1, 2, 3]);
    expect(result.returned).toBe(3);
    expect(result.hasMore).toBe(true);
  });

  it("handles empty array", () => {
    const result = pagedResult("projects", [], 10);
    expect(result.projects).toEqual([]);
    expect(result.returned).toBe(0);
    expect(result.hasMore).toBe(false);
  });

  it("handles limit of 1", () => {
    const items = ["a", "b"]; // fetched 2, limit is 1
    const result = pagedResult("items", items, 1);
    expect(result.items).toEqual(["a"]);
    expect(result.returned).toBe(1);
    expect(result.hasMore).toBe(true);
  });

  it("preserves the collection key in the returned object", () => {
    const result = pagedResult("articles", [{ id: "1" }], 10);
    expect(result).toHaveProperty("articles");
    expect(result).toHaveProperty("returned");
    expect(result).toHaveProperty("hasMore");
  });
});

// ── @paginated decorator ───────────────────────────────────────────────────

describe("@paginated decorator", () => {
  it("passes limit+1 to the method so it fetches an extra item", async () => {
    const received: number[] = [];

    class TestAction {
      @paginated({ key: "items", defaultLimit: 5, maxLimit: 10 })
      async execute(args: { limit?: number }) {
        received.push(args.limit!);
        return { items: [1, 2, 3, 4, 5, 6] }; // 6 items returned for limit=5
      }
    }

    const action = new TestAction();
    await action.execute({ limit: 5 });
    expect(received[0]).toBe(6); // decorator passed 5+1
  });

  it("slices results back to the requested limit", async () => {
    class TestAction {
      @paginated({ key: "items", defaultLimit: 5, maxLimit: 10 })
      async execute(args: { limit?: number }) {
        return { items: [1, 2, 3, 4, 5, 6] };
      }
    }

    const result = await new TestAction().execute({ limit: 5 });
    expect(result.items).toEqual([1, 2, 3, 4, 5]);
    expect(result.hasMore).toBe(true);
    expect(result.returned).toBe(5);
  });

  it("does not set hasMore when the method returns fewer than limit+1 items", async () => {
    class TestAction {
      @paginated({ key: "items", defaultLimit: 10, maxLimit: 100 })
      async execute(args: { limit?: number }) {
        return { items: [1, 2, 3] }; // only 3 items exist
      }
    }

    const result = await new TestAction().execute({ limit: 10 });
    expect(result.items).toEqual([1, 2, 3]);
    expect(result.hasMore).toBe(false);
    expect(result.returned).toBe(3);
  });

  it("applies defaultLimit when args.limit is omitted", async () => {
    const received: number[] = [];

    class TestAction {
      @paginated({ key: "items", defaultLimit: 7, maxLimit: 100 })
      async execute(args: { limit?: number }) {
        received.push(args.limit!);
        return { items: [] };
      }
    }

    await new TestAction().execute({});
    expect(received[0]).toBe(8); // defaultLimit(7) + 1
  });

  it("clamps limit to maxLimit", async () => {
    const received: number[] = [];

    class TestAction {
      @paginated({ key: "items", defaultLimit: 5, maxLimit: 10 })
      async execute(args: { limit?: number }) {
        received.push(args.limit!);
        return { items: [] };
      }
    }

    await new TestAction().execute({ limit: 999 });
    expect(received[0]).toBe(11); // clamped to maxLimit(10) + 1
  });

  it("preserves other properties on the result object", async () => {
    class TestAction {
      @paginated({ key: "items", defaultLimit: 5, maxLimit: 10 })
      async execute(args: { limit?: number }) {
        return { items: [1, 2], extra: "hello" };
      }
    }

    const result = await new TestAction().execute({});
    expect((result as any).extra).toBe("hello");
  });

  it("adds noteOnMore when hasMore is true", async () => {
    class TestAction {
      @paginated({ key: "items", defaultLimit: 5, maxLimit: 10, noteOnMore: "there are more" })
      async execute(args: { limit?: number }) {
        return { items: [1, 2, 3, 4, 5, 6] }; // 6 items → hasMore
      }
    }

    const result = await new TestAction().execute({ limit: 5 });
    expect((result as any).note).toBe("there are more");
  });

  it("does not add note when hasMore is false", async () => {
    class TestAction {
      @paginated({ key: "items", defaultLimit: 5, maxLimit: 10, noteOnMore: "there are more" })
      async execute(args: { limit?: number }) {
        return { items: [1, 2] }; // only 2 items, no hasMore
      }
    }

    const result = await new TestAction().execute({ limit: 5 });
    expect((result as any).note).toBeUndefined();
  });

  it("handles limit=1 boundary correctly", async () => {
    class TestAction {
      @paginated({ key: "items", defaultLimit: 10, maxLimit: 100 })
      async execute(args: { limit?: number }) {
        return { items: ["a", "b"] }; // fetched limit+1=2
      }
    }

    const result = await new TestAction().execute({ limit: 1 });
    expect(result.items).toEqual(["a"]);
    expect(result.hasMore).toBe(true);
    expect(result.returned).toBe(1);
  });
});
