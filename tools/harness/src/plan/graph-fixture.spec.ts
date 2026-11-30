import { describe, expect, it } from "vitest";
import { buildWorkGraph } from "./graph.js";
import { issue, nodeOf } from "./graph-support.js";

// The live tracker's #2115 (owner purchases) and the five tickets parked behind
// it, as they stood on 2026-11-29. None carries a shape or a ## Files section yet.
const owner = issue({
  number: 2115,
  labels: ["ready-for-human"],
  body: "## When done\n\nComment here with what was bought.\n",
});
const PARKED = [1624, 1622, 2067, 1651, 1625];
const dependents = [
  issue({
    number: 1624,
    labels: ["ready-for-agent", "horizon:then"],
    blockedBy: [2115],
  }),
  issue({
    number: 1622,
    labels: ["ready-for-agent", "horizon:then"],
    blockedBy: [2115],
  }),
  issue({ number: 2067, labels: ["horizon:then"], blockedBy: [2115] }),
  issue({ number: 1651, labels: ["horizon:then"], blockedBy: [2115] }),
  issue({
    number: 1625,
    labels: ["ready-for-agent", "horizon:then"],
    blockedBy: [2115],
  }),
];

describe("buildWorkGraph on #2115 and its dependents", () => {
  it("builds #2115 as an owner action with no shape, product or files", () => {
    expect(nodeOf([owner, ...dependents], 2115)).toEqual({
      number: 2115,
      state: "open",
      shape: undefined,
      product: undefined,
      files: [],
      ownerAction: true,
      spec: false,
    });
  });

  it("builds one needed-to-build edge from #2115 to each dependent", () => {
    const graph = buildWorkGraph([owner, ...dependents]);
    expect(graph.edges).toEqual(
      PARKED.map((blocked) => ({
        blocker: 2115,
        blocked,
        kind: "needed-to-build",
        hotFile: false,
      })),
    );
  });

  it("builds no dependent as an owner action", () => {
    const graph = buildWorkGraph([owner, ...dependents]);
    for (const blocked of PARKED) {
      expect(graph.nodes.get(blocked)?.ownerAction).toBe(false);
    }
  });

  it("makes the edge into a dependent that becomes a live proof needed-to-prove", () => {
    const proof = dependents.map((d) =>
      d.number === 1624
        ? { ...d, labels: [...d.labels, "shape:live-proof"] }
        : d,
    );
    const graph = buildWorkGraph([owner, ...proof]);
    expect(graph.edges.find((e) => e.blocked === 1624)?.kind).toBe(
      "needed-to-prove",
    );
    expect(graph.edges.find((e) => e.blocked === 1622)?.kind).toBe(
      "needed-to-build",
    );
  });
});
