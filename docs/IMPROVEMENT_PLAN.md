# YouTrack MCP Server — Improvement Plan

Master index of improvements implemented across phases 1–3.

---

## Phase 1 — P0 Bug Fixes

| # | Issue | File | Status |
|---|-------|------|--------|
| 1.1 | Missing `await` on `processMessage()` — concurrent messages can interleave | `src/transport/stdio-transport.ts:255` | ✅ Done |
| 1.2 | Verify POST vs PUT for `updateIssue` | `src/youtrack/issues.ts:177` | ✅ Verified — POST is correct for YouTrack |
| 1.3 | Remove `RETRY_ALL_OPERATIONS` — mutations must never retry | `src/youtrack/client.ts` | ✅ Done |
| 1.4 | Fix cache `set()` race condition — eviction could delete freshly written entries | `src/performance/metadata-cache.ts` | ✅ Done |
| 1.5 | Fix tag cache not invalidated on project change | `src/youtrack/articles.ts` + `metadata-cache-integration.ts` | ✅ Done |

## Phase 2 — P1 Architecture Fixes

| # | Issue | File | Status |
|---|-------|------|--------|
| 2.1 | Remove unused `node-fetch` dependency | `package.json` | ✅ Done |
| 2.2 | Fix cache cleanup timer leak — `destroy()` not called on shutdown | `src/mcp-multi-transport-server.ts` | ✅ Done |
| 2.3 | Wire `ConnectionPool` at startup — pool exists but is never instantiated | `src/mcp-multi-transport-server.ts` | ✅ Done |
| 2.4 | Fix query-builder quote escaping in `withText()`, `inSummary()`, `inDescription()` | `src/youtrack/query-builder.ts` | ✅ Done |
| 2.5 | Document HTTP notification limitation | `docs/MULTI_TRANSPORT_SETUP.md` | ✅ Done |

## Phase 3 — Hexagonal Outbound Ports

| # | Issue | Files | Status |
|---|-------|-------|--------|
| 3.1 | Define port interfaces | `src/ports/*.ts` | ✅ Done |
| 3.2 | YouTrack adapter implementations | `src/adapters/youtrack/*.ts` | ✅ Done |
| 3.3 | Cache decorator adapters | `src/adapters/cache/*.ts` | ✅ Done |
| 3.4 | Wire repositories at startup | `src/mcp-multi-transport-server.ts` | ✅ Done |
| 3.5 | Migrate tool implementations to use injected repositories | `src/tools/**` | 🔄 Partial — 10 of 16 tools migrated; 6 remaining (`bulkUpdateIssues`, `linkIssues`, `manageComments`, `getAttachments`, `changeIssueState`, `getCurrentUser`) |

---

## Architecture Decision Records

- [ADR-001: Hexagonal Outbound Ports](adr/001-hexagonal-outbound-ports.md)
- [ADR-002: Cache Architecture](adr/002-cache-architecture.md)
- [ADR-003: Retry and Resilience](adr/003-retry-and-resilience.md)

---

## Out of Scope (Future Work)

The following were identified but deferred:

- **Circuit Breaker** — prevent cascading failures when YouTrack is degraded
- **Global Semaphore** — rate limiting across all tool calls, not just bulk ops
- **Protocol-level timeout** — wrap `handleMessage()` with a timeout to prevent stuck handlers
- **TypeScript strictness** — enable `noUnusedLocals`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`
- **Typed field builders** — replace `Record<string, any>` for YouTrack field construction
- **SDK transport migration** — replace custom stdio/HTTP transports with `@modelcontextprotocol/sdk` built-ins
