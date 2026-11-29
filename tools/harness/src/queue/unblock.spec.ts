import { describe, expect, expectTypeOf, it } from "vitest";
import {
  unblockOf,
  type Unblock,
  type UnblockEdge,
  type UnblockInput,
} from "./unblock.js";

const edge = (blocker: number, blocked: number): UnblockEdge => ({
  blocker,
  blocked,
  hotFile: false,
});

const hot = (blocker: number, blocked: number): UnblockEdge => ({
  blocker,
  blocked,
  hotFile: true,
});

const input = (
  edges: readonly UnblockEdge[],
  open: readonly number[],
): UnblockInput => ({ edges, open: new Set(open) });

describe("the unblock counter's signature", () => {
  it("takes one item and an edge list with the open items, and returns the dependents and the ready ones", () => {
    expectTypeOf(unblockOf).parameters.toEqualTypeOf<[number, UnblockInput]>();
    expectTypeOf(unblockOf).returns.toEqualTypeOf<Unblock>();
    expectTypeOf<UnblockEdge>().toEqualTypeOf<{
      readonly blocker: number;
      readonly blocked: number;
      readonly hotFile: boolean;
    }>();
    expectTypeOf<UnblockInput>().toEqualTypeOf<{
      readonly edges: readonly UnblockEdge[];
      readonly open: ReadonlySet<number>;
    }>();
    expectTypeOf<Unblock>().toEqualTypeOf<{
      readonly dependents: ReadonlySet<number>;
      readonly ready: ReadonlySet<number>;
    }>();
  });
});

describe("the unblock counter's walk", () => {
  it("counts every open item that transitively waits on the item, and the direct one that is ready", () => {
    const result = unblockOf(
      1,
      input([edge(1, 2), edge(2, 3), edge(3, 4)], [1, 2, 3, 4]),
    );

    expect(result.dependents).toEqual(new Set([2, 3, 4]));
    expect(result.ready).toEqual(new Set([2]));
  });

  it("never counts the item itself, even when the links form a cycle through it", () => {
    const result = unblockOf(
      1,
      input([edge(1, 2), edge(2, 3), edge(3, 1)], [1, 2, 3]),
    );

    expect(result.dependents).toEqual(new Set([2, 3]));
    expect(result.ready).toEqual(new Set([2]));
  });

  it("terminates on a cycle that does not pass through the item, and counts each member once", () => {
    const result = unblockOf(
      1,
      input([edge(1, 2), edge(2, 3), edge(3, 2)], [1, 2, 3]),
    );

    expect(result.dependents).toEqual(new Set([2, 3]));
  });

  it("returns each dependent once when two routes reach it", () => {
    const result = unblockOf(
      1,
      input([edge(1, 2), edge(1, 3), edge(2, 4), edge(3, 4)], [1, 2, 3, 4]),
    );

    expect(result.dependents.size).toBe(3);
    expect(result.dependents).toEqual(new Set([2, 3, 4]));
  });

  it("holds a direct dependent back from ready while it has another open blocker", () => {
    const result = unblockOf(
      1,
      input([edge(1, 3), edge(2, 3), edge(1, 4)], [1, 2, 3, 4]),
    );

    expect(result.dependents).toEqual(new Set([3, 4]));
    expect(result.ready).toEqual(new Set([4]));
  });

  it("returns empty sets for an item that is not open", () => {
    const result = unblockOf(1, input([edge(1, 2)], [2]));

    expect(result).toEqual({ dependents: new Set(), ready: new Set() });
  });

  it("returns empty sets for an item with no dependents", () => {
    const result = unblockOf(5, input([edge(1, 2)], [1, 2, 5]));

    expect(result).toEqual({ dependents: new Set(), ready: new Set() });
  });
});

describe("closed items", () => {
  it("never returns a closed direct dependent", () => {
    const result = unblockOf(1, input([edge(1, 2)], [1]));

    expect(result.dependents).toEqual(new Set());
    expect(result.ready).toEqual(new Set());
  });

  it("does not walk through a closed item, so an open item behind it is not counted", () => {
    const result = unblockOf(1, input([edge(1, 2), edge(2, 3)], [1, 3]));

    expect(result.dependents).toEqual(new Set());
  });

  it("lets a closed blocker hold nothing back from ready", () => {
    const result = unblockOf(1, input([edge(1, 3), edge(2, 3)], [1, 3]));

    expect(result.dependents).toEqual(new Set([3]));
    expect(result.ready).toEqual(new Set([3]));
  });
});

describe("hot-file edges", () => {
  it("does not walk a hot-file edge, so its dependent is not counted", () => {
    const result = unblockOf(1, input([hot(1, 2)], [1, 2]));

    expect(result.dependents).toEqual(new Set());
    expect(result.ready).toEqual(new Set());
  });

  it("does not walk past a hot-file edge in the middle of a chain", () => {
    const result = unblockOf(1, input([edge(1, 2), hot(2, 3)], [1, 2, 3]));

    expect(result.dependents).toEqual(new Set([2]));
  });

  it("lets an open hot-file blocker hold no dependent back from ready", () => {
    const result = unblockOf(1, input([edge(1, 3), hot(2, 3)], [1, 2, 3]));

    expect(result.dependents).toEqual(new Set([3]));
    expect(result.ready).toEqual(new Set([3]));
  });
});

describe("cross-product edges", () => {
  it("counts a link between two products in full, with no product filter", () => {
    // The counter sees no product: an edge from one product's item to another's
    // is a dependency like any other.
    const result = unblockOf(
      1,
      input([edge(1, 900), edge(900, 901)], [1, 900, 901]),
    );

    expect(result.dependents).toEqual(new Set([900, 901]));
    expect(result.ready).toEqual(new Set([900]));
  });
});

describe("#2115's dependents as a fixture", () => {
  // The owner-purchases item (#2115) and the tickets recorded as waiting on it
  // (graph-fixture.spec.ts: #1624, #1622, #2067, #1651, #1625), plus #1678,
  // which the live tracker records as blocked by #1624.
  const fixture = input(
    [
      edge(2115, 1624),
      edge(2115, 1622),
      edge(2115, 2067),
      edge(2115, 1651),
      edge(2115, 1625),
      edge(1624, 1625),
      edge(1624, 1678),
    ],
    [2115, 1624, 1622, 2067, 1651, 1625, 1678],
  );

  it("counts every dependent of #2115 once, transitively", () => {
    const result = unblockOf(2115, fixture);

    expect(result.dependents).toEqual(
      new Set([1624, 1622, 2067, 1651, 1625, 1678]),
    );
  });

  it("returns as ready the direct dependents with no other open blocker", () => {
    const result = unblockOf(2115, fixture);

    // #1625 waits on #1624 too, so it is not ready; #1678 is not a direct dependent.
    expect(result.ready).toEqual(new Set([1624, 1622, 2067, 1651]));
  });
});

describe("the unblock counter's purity", () => {
  it("returns the same answer on every call and leaves its input unchanged", () => {
    const edges = [edge(1, 2), edge(2, 3), hot(1, 4)];
    const open = new Set([1, 2, 3, 4]);
    const before = JSON.stringify({ edges, open: [...open] });

    const first = unblockOf(1, { edges, open });
    const second = unblockOf(1, { edges, open });

    expect(second).toEqual(first);
    expect(JSON.stringify({ edges, open: [...open] })).toBe(before);
  });
});
