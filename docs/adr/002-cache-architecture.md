# ADR-002: Cache Architecture

**Status:** Accepted  
**Date:** 2026-05-27  
**Deciders:** Engineering

---

## Context

The codebase had two separate caching mechanisms that weren't coordinated:

1. **`MetadataCache`** (`src/performance/metadata-cache.ts`) — a general-purpose TTL cache used only for project metadata lookups
2. **`tagCache`** (`src/youtrack/articles.ts`) — a module-level `Map` with manual TTL logic, used only for project tags

Problems:
- `tagCache` was never invalidated when `invalidateProjectCache()` was called — stale tags could persist
- `MetadataCache` was not integrated into tool implementations — only project lookups used it
- Cache cleanup timer in `MetadataCache` was started but never cancelled on server shutdown

---

## Decision

### Short-term (Phase 1 + 2)

1. **Wire tag cache invalidation**: Expose `invalidateTagCache(projectId)` from `articles.ts` and call it from `invalidateProjectCache()` in `metadata-cache-integration.ts`. ✅ Done.
   The standalone `tagCache` Map in `articles.ts` remains for now — it has its own 5-minute TTL and is separate from `MetadataCache`. Full unification is deferred to future work.

2. **Fix cleanup timer leak**: `MetadataCache.destroy()` already exists. Call it in `MultiTransportMCPServer.stop()`. ✅ Done.

### Long-term (Phase 3)

Cache injection moves to the port boundary via the `CachedXRepository` decorator pattern (see ADR-001). Rather than calling cache APIs inside tool logic, caching is a transparent concern applied by choosing which adapter to wire at startup:

```
startup:  new CachedProjectRepository(new YouTrackProjectRepository(client), cache)
          new YouTrackIssueRepository(client)   // no cache for individual issue fetches
```

This means:
- Caching decisions are made in one place (startup wiring), not scattered across tools
- Each repository adapter is independently testable with or without caching
- Cache invalidation is explicit — the adapter calls `cache.invalidate()` on write operations

---

## Cache Invalidation Strategy

| Operation | What to invalidate |
|-----------|-------------------|
| Create project | `project:list` |
| Update project | `project:{key}`, `project:details:{key}`, `project:states:{key}`, `project:tags:{id}` |
| Create/update article | `project:tags:{projectId}` |
| Create/update issue | `project:customFields:{projectId}` (if custom fields change) |

Write-through invalidation is called inside the adapter's write methods, not in the tool layer.

---

## Consequences

**Good:**
- Single cache instance, single invalidation path
- Caching can be disabled globally by swapping adapters (useful for debugging)
- Cache behaviour is visible at the wiring layer — easy to reason about

**Bad / Trade-offs:**
- `CachedProjectRepository` adds a small method-call overhead per request (negligible)
- The existing `metadata-cache-integration.ts` helper functions remain for backward compatibility during transition but will eventually be replaced by adapter methods
