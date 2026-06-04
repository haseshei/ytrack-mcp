# YouTrack MCP Server — Improvement Plan

Master index of improvements implemented across phases 1–4.

---

## Phase 1 — P0 Bug Fixes

| # | Issue | File | Status |
|---|-------|------|--------|
| 1.1 | Missing `await` on `processMessage()` — concurrent messages could interleave | `src/transport/stdio-transport.ts` | ✅ Done — serialised via `pendingProcessing` promise chain |
| 1.2 | Verify POST vs PUT for `updateIssue` | `src/youtrack/issues.ts` | ✅ Verified — POST is correct for YouTrack field updates |
| 1.3 | Remove `RETRY_ALL_OPERATIONS` — mutations must never retry | `src/youtrack/client.ts` | ✅ Done |
| 1.4 | Fix cache `set()` race condition — eviction could delete freshly written entry | `src/cache/metadata-cache.ts` | ✅ Done — eviction guard `!cache.has(key)` |
| 1.5 | Tag cache not invalidated on project change | `src/youtrack/articles.ts`, `src/youtrack/metadata-cache-integration.ts` | ✅ Done |

## Phase 2 — P1 Architecture Fixes

| # | Issue | File | Status |
|---|-------|------|--------|
| 2.1 | Remove unused `node-fetch` dependency | `package.json` | ✅ Done |
| 2.2 | Cache cleanup timer leak — `destroy()` not called on shutdown | `src/mcp-multi-transport-server.ts` | ✅ Done |
| 2.3 | `ConnectionPool` built but never instantiated | `src/mcp-multi-transport-server.ts` | ✅ Done |
| 2.4 | Query-builder quote escaping in `withText()`, `inSummary()`, `inDescription()` | `src/youtrack/query-builder.ts` | ✅ Done — `escapeQueryString` helper |
| 2.5 | Document HTTP notification limitation (tools/list_changed push not supported) | `docs/MULTI_TRANSPORT_SETUP.md` | ✅ Done |

## Phase 3 — Hexagonal Outbound Ports

| # | Change | Files | Status |
|---|--------|-------|--------|
| 3.1 | Port interfaces for all domain areas | `src/ports/*.ts` | ✅ Done |
| 3.2 | YouTrack REST adapter implementations | `src/adapters/youtrack/*.ts` | ✅ Done |
| 3.3 | Cache-aside decorator adapters | `src/adapters/cache/*.ts` | ✅ Done |
| 3.4 | Wire repository container at startup | `src/mcp-multi-transport-server.ts` | ✅ Done |
| 3.5 | Migrate all tool implementations to use ports | `src/tools/**` | ✅ Done — all tools use `getRepositoryContainer()` |

See [ADR-001](adr/001-hexagonal-outbound-ports.md) for design rationale.

## Phase 4 — Tool Layer Refactor

| # | Change | Files | Status |
|---|--------|-------|--------|
| 4.1 | `pagedResult()` helper and `@paginated` TC39 Stage 3 decorator | `src/tools/pagination.ts` | ✅ Done |
| 4.2 | Action class pattern for all tools — replace god-destructures and switch statements with typed action classes and dispatch tables | `src/tools/*/actions/`, `src/tools/*/manage-*.ts` | ✅ Done |
| 4.3 | Fix circular-reference detection in article hierarchy — `idReadable` traversal | `src/youtrack/articles.ts` | ✅ Done |
| 4.4 | Fix `/api/tags` missing from test mock | `tests/helpers/mock-youtrack.ts` | ✅ Done |

---

## Architecture Decision Records

- [ADR-001: Hexagonal Outbound Ports](adr/001-hexagonal-outbound-ports.md)
- [ADR-002: Cache Architecture](adr/002-cache-architecture.md)
- [ADR-003: Retry and Resilience](adr/003-retry-and-resilience.md)

---

## Out of Scope (Future Work)

Identified but deferred:

- **Circuit Breaker** — fail fast when YouTrack is degraded, with automatic recovery (see ADR-003)
- **Global Request Semaphore** — cap concurrent requests across all tool calls, not just bulk ops (see ADR-003)
- **Missing retry error codes** — `ESOCKETTIMEDOUT`, `ERR_HTTP2_STREAM_CANCEL` not in `retry.ts` (see ADR-003)
- **Protocol-level timeout** — wrap `handleMessage()` with a deadline to prevent stuck handlers
- **TypeScript strictness** — `noUnusedLocals`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`
- **Typed field builders** — replace `Record<string, any>` for YouTrack custom field construction
- **SDK transport migration** — replace custom stdio/HTTP transports with `@modelcontextprotocol/sdk` built-ins
- **Step 6: Simplify `generateSummary()`** — remove 150-line fragile heuristic in `mcp-response.ts`
- **Step 7: Remove dead ChatGPT transformer code** — unused response transformation in `mcp-response.ts`
- **Step 8: Validation helper conventions** — consolidate error code patterns across action classes
