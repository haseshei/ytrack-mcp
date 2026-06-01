# ADR-001: Hexagonal Outbound Ports

**Status:** Accepted  
**Date:** 2026-05-27  
**Deciders:** Engineering

---

## Context

The codebase built solid infrastructure — a connection pool, a metadata cache, retry logic — but none of it was actually wired to the tool layer. Every tool called `getYouTrackClient().request()` directly. The reason: there was no abstraction between tools and the HTTP client. Injecting the cache or pool would have required touching every tool file individually.

Additionally, unit-testing tools required mocking HTTP at a low level. There was no seam to inject a test double.

The architecture review identified this as the root cause of three P1 issues:
- Connection pool built but never used (no injection point)
- Cache wrappers exist but tools bypass them (no injection point)
- Tools are hard to test without a live YouTrack (no abstraction)

---

## Decision

Add outbound ports (repository interfaces) on the YouTrack side of the application. Tools depend on these interfaces, not on the HTTP client directly.

```
[Tool] → [IIssueRepository] → [YouTrackIssueRepository] → [YouTrackClient] → YouTrack API
                           ↑
               [CachedIssueRepository] (decorator)
```

The port layer lives in `src/ports/`. It contains only TypeScript interfaces — no imports from YouTrack, undici, or any infrastructure. Concrete implementations live in `src/adapters/youtrack/` (HTTP) and `src/adapters/cache/` (cache decorators).

---

## Rejected Alternatives

**Full Domain-Driven Design (DDD)**  
Would introduce domain entities, value objects, domain services, and application services as separate concepts. The domain here is too thin — these tools are orchestration, not business logic. Full DDD would be ceremony without benefit.

**Complex query specification pattern**  
Some repository patterns use Specification objects to compose query criteria. YouTrack already has a rich query language; building a specification layer on top would duplicate that. The repository interfaces use simple method signatures with typed parameters instead.

**Keep everything as-is, just inject the client**  
Injecting `YouTrackClient` directly into tools would solve the testability problem but not the cache/pool problem. You'd still need to wrap client calls with cache logic inside each tool. The decorator pattern on the repository is cleaner.

---

## Consequences

**Good:**
- Cache injection is now natural: wrap `YouTrackProjectRepository` with `CachedProjectRepository` at startup
- Connection pool flows through `YouTrackClient` which all adapters use
- Tools can be unit-tested with a mock repository implementation
- Adding a second issue tracker (hypothetical) means writing a new adapter, not touching any tool

**Bad / Trade-offs:**
- More files — each domain area gets a port + adapter(s)
- Existing `src/youtrack/*.ts` files don't go away immediately — adapters wrap them rather than replacing, so there's a transitional period with two layers
- Tool function signatures change (accept repository parameter instead of calling global `client()`) — all tool files need updating

**Phase 3.5 status: Partial.** 10 of 16 tools have been migrated to use injected repositories. 6 tools still bypass the port layer with TODO comments: `bulkUpdateIssues`, `linkIssues`, `manageComments`, `getAttachments`, `changeIssueState`, `getCurrentUser`.

---

## Implementation Notes

Port interfaces are in `src/ports/`. They use types from `src/youtrack/types.ts` — the types file is shared infrastructure, not part of the YouTrack adapter specifically.

Repositories are injected at server startup in `mcp-multi-transport-server.ts`. A `RepositoryContainer` holds all instances and is passed to the tool registry so tools can access what they need.

The `src/youtrack/*.ts` files (issues.ts, projects.ts, etc.) are kept and used by the YouTrack adapters. This avoids a big-bang rewrite — adapters delegate to the existing functions.
