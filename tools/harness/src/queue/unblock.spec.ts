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

  it("returns empty dependents and empty ready items from the stub, whatever the edges, until the real counter lands", () => {
    const input: UnblockInput = {
      edges: [edge(1, 2), edge(2, 3)],
      open: new Set([1, 2, 3]),
    };

    expect(unblockOf(1, input)).toEqual({
      dependents: new Set(),
      ready: new Set(),
    });
  });
});
