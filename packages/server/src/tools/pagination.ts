/**
 * Pagination utilities for MCP tool handlers.
 *
 * Two complementary APIs:
 *
 *   pagedResult(key, rawItems, requestedLimit)
 *     Functional helper — call it explicitly inside an action handler when
 *     you already hold the over-fetched array.
 *
 *   @paginated({ key, defaultLimit, maxLimit })
 *     TC39 Stage 3 method decorator — wraps a class action method so the
 *     method body never sees the limit+1 detail; it just returns the domain
 *     objects and the decorator adds { returned, hasMore }.
 *
 * Both use the limit+1 trick: fetch requestedLimit+1 items from the API so
 * we can detect hasMore without a second round-trip.
 */

// ── Types ──────────────────────────────────────────────────────────────────

export interface PagedResult<_K extends string, T> {
  [key: string]: T[] | number | boolean;
  returned: number;
  hasMore: boolean;
}

export type PagedResponse<K extends string, T> = Record<K, T[]> & {
  returned: number;
  hasMore: boolean;
};

export interface PaginationOptions {
  /** The property name of the collection in the returned object (e.g. "issues", "articles"). */
  key: string;
  /** Items per page when the caller omits the limit param. */
  defaultLimit: number;
  /** Absolute ceiling enforced before the +1 is applied. */
  maxLimit: number;
  /** Optional guidance added to the result when hasMore is true. */
  noteOnMore?: string;
}

// ── pagedResult ────────────────────────────────────────────────────────────

/**
 * Build a paginated response envelope from an over-fetched item array.
 *
 * The caller is responsible for requesting `requestedLimit + 1` items from
 * the upstream API before calling this helper. This function detects whether
 * more items exist, slices back to `requestedLimit`, and adds the standard
 * pagination fields.
 *
 * @example
 * const raw = await repo.search(query, requestedLimit + 1);
 * return pagedResult("issues", raw, requestedLimit);
 * // → { issues: [...50 items], returned: 50, hasMore: true }
 */
export function pagedResult<K extends string, T>(
  key: K,
  rawItems: T[],
  requestedLimit: number
): PagedResponse<K, T> {
  const hasMore = rawItems.length > requestedLimit;
  const items = hasMore ? rawItems.slice(0, requestedLimit) : rawItems;
  return {
    [key]: items,
    returned: items.length,
    hasMore,
  } as PagedResponse<K, T>;
}

// ── @paginated decorator ───────────────────────────────────────────────────

/**
 * TC39 Stage 3 method decorator that adds pagination behaviour to an action
 * class method.
 *
 * The decorated method receives `args.limit` pre-incremented by 1 so it can
 * pass the value directly to the repository. The decorator then slices the
 * result back to `requestedLimit` and injects `returned` and `hasMore`.
 *
 * Requirements for the decorated method:
 *   - Must accept an object with an optional `limit?: number` property.
 *   - Must return an object whose `opts.key` property is an array.
 *
 * @example
 * class SearchIssuesAction {
 *   @paginated({ key: "issues", defaultLimit: 50, maxLimit: 200 })
 *   async execute(args: { query?: string; limit?: number }) {
 *     return { issues: await this.repos.issues.search(args.query, args.limit) };
 *   }
 * }
 */
export function paginated(opts: PaginationOptions) {
  return function <This, Args extends { limit?: number }, Return extends { [k: string]: unknown[] }>(
    originalMethod: (this: This, args: Args) => Promise<Return>,
    _context: ClassMethodDecoratorContext<This, (args: Args) => Promise<Return>>
  ) {
    return async function (this: This, args: Args): Promise<Return & { returned: number; hasMore: boolean }> {
      const requestedLimit = Math.min(
        args.limit ?? opts.defaultLimit,
        opts.maxLimit
      );

      const result = await originalMethod.call(this, {
        ...args,
        limit: requestedLimit + 1,
      });

      const items = result[opts.key as keyof Return] as unknown[];
      const hasMore = items.length > requestedLimit;
      const sliced = hasMore ? items.slice(0, requestedLimit) : items;

      return {
        ...result,
        [opts.key]: sliced,
        returned: sliced.length,
        hasMore,
        ...(hasMore && opts.noteOnMore ? { note: opts.noteOnMore } : {}),
      } as Return & { returned: number; hasMore: boolean };
    };
  };
}
