# ADR-003: Retry and Resilience

**Status:** Accepted (removal); Proposed (circuit breaker, semaphore)  
**Date:** 2026-05-27  
**Deciders:** Engineering

---

## Context

The existing retry logic in `src/youtrack/retry.ts` correctly handles transient network failures for read operations (GET). However, the codebase contained a `RETRY_ALL_OPERATIONS` environment variable that, when set, enabled retries for mutations (POST, PUT, DELETE).

Retrying mutations violates idempotency:
- A `createIssue` call that succeeds but times out on response would be retried, creating a duplicate issue
- A `createComment` retry would post the comment twice
- A `changeIssueState` retry could double-apply a state transition

The code contained a warning about this but the feature existed and was configurable.

---

## Decision: Remove `RETRY_ALL_OPERATIONS`

The feature is removed entirely. The `retryAllOperations` flag, the env var check, and the mutation retry branch are deleted from `src/youtrack/client.ts`.

**Rule going forward:** Only idempotent HTTP methods (GET, HEAD, OPTIONS) are retried. Mutations fail fast on error. Callers handle failures explicitly.

This is not a loss of capability — if a mutation fails transiently, the correct response is to surface the error to the user (Claude) so they can decide to retry explicitly, not to silently retry at the transport layer.

---

## Proposed: Circuit Breaker (Future Work)

**Status:** Not yet implemented — identified as Phase 4 work.

**Problem:** If YouTrack is degraded (slow, returning 5xx), the current server will keep sending requests until each one times out. A bulk operation against a degraded YouTrack floods it further.

**Proposed approach:** Wrap `YouTrackClient.request()` with a circuit breaker:
- **Closed** (normal): requests pass through
- **Open** (tripped): requests fail fast for a cooldown period (e.g., 30s)
- **Half-open** (testing): one probe request; if it succeeds, close the circuit

Trip threshold: 5 consecutive failures or 50% error rate in a 10s window.

Library to use: implement inline (simple state machine) rather than adding a dependency — the logic is ~50 lines.

---

## Proposed: Global Request Semaphore (Future Work)

**Status:** Not yet implemented — identified as Phase 4 work.

**Problem:** Bulk operations respect a concurrency limit (`BULK_UPDATE_MAX_CONCURRENT`), but individual tool calls (search, get, create) have no global rate limit. Heavy agentic use — Claude making 20+ sequential tool calls — can hit YouTrack's API rate limits with no protection.

**Proposed approach:** Add a semaphore at the `YouTrackClient.request()` level, separate from the bulk operation limiter:
- Global limit: 10 concurrent requests across all operations
- Tool-level operations respect the same budget as bulk operations

This does not affect latency for single sequential calls (semaphore acquired immediately when below limit) but prevents thundering-herd scenarios.

---

## Missing Retry Error Codes

The review identified two error codes not handled by `isRetryableError()` in `src/youtrack/retry.ts`:
- `ESOCKETTIMEDOUT` — socket-level timeout
- `ERR_HTTP2_STREAM_CANCEL` — HTTP/2 stream cancellation

Both are transient and should be retried. Fix: add them to the error code check list in `retry.ts:243`.

⚠️ Not yet implemented — tracked as future work.
