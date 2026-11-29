/**
 * The queue's unblock counter (plan 18 Step 2). Pure: the caller passes the
 * edges and the open items in, so nothing here reads GitHub or the ledger.
 */

/** One blocked-by link: `blocked` waits on `blocker`. A plan graph edge carries these fields and more, and passes as it is. */
export interface UnblockEdge {
  readonly blocker: number;
  readonly blocked: number;
  /** The link exists only because the two share a file (`edge:hot-file`), so it is not a dependency. */
  readonly hotFile: boolean;
}

export interface UnblockInput {
  readonly edges: readonly UnblockEdge[];
  /** The open items. Any number not listed here is closed. */
  readonly open: ReadonlySet<number>;
}

export interface Unblock {
  /** The open items that transitively wait on the item, each once. Its size is the unblock count. */
  readonly dependents: ReadonlySet<number>;
  /** The direct dependents with no other open blocker, so closing the item makes them ready. */
  readonly ready: ReadonlySet<number>;
}

/**
 * The unblock counter for one item, over a given edge list. The walk follows
 * blocked-by links from the item to the open items that wait on it:
 *
 * - `dependents` holds every open item that transitively waits on `item`,
 *   each once. Its size is the unblock count. `item` is never among them,
 *   even when the links form a cycle.
 * - `ready` holds the direct dependents whose every other blocker is closed,
 *   so closing `item` makes them ready.
 *
 * Hot-file edges are dropped before the walk: a shared file serializes two
 * tickets, but it is not a dependency. So the walk never crosses one, and a
 * hot-file blocker never holds a dependent back from `ready`.
 *
 * Closed items are ignored. An item not in `open` is never walked or returned,
 * and a closed blocker waits on nothing. An item that is not open has an empty
 * result. Every other edge counts in full, across products.
 *
 * The walk is cycle-safe and visits each item once. The function is pure and
 * does not change its input. A weighting, as graph adds, is a separate
 * function; it never changes the count made here.
 *
 * Stub: this returns empty sets until the real counter lands (#2248).
 */
export const unblockOf: (
  item: number,
  input: UnblockInput,
) => Unblock = () => ({
  dependents: new Set<number>(),
  ready: new Set<number>(),
});
