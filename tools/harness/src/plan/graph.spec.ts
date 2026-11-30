import { describe, expect, it } from "vitest";
import { GraphBuildError, buildWorkGraph } from "./graph.js";
import { issue } from "./graph-support.js";

describe("buildWorkGraph edge kind", () => {
  it.each([
    ["decision", "needed-to-build"],
    ["contract", "needed-to-build"],
    ["impl", "needed-to-build"],
    ["dev-tooling", "needed-to-build"],
    ["live-proof", "needed-to-prove"],
    ["activation", "needed-to-prove"],
  ] as const)("makes an edge into a shape:%s ticket %s", (shape, kind) => {
    const graph = buildWorkGraph([
      issue({ number: 1 }),
      issue({ number: 2, labels: [`shape:${shape}`], blockedBy: [1] }),
    ]);
    expect(graph.edges).toEqual([
      { blocker: 1, blocked: 2, kind, hotFile: false },
    ]);
  });

  it("counts an edge into a ticket with no shape label as needed-to-build", () => {
    const graph = buildWorkGraph([
      issue({ number: 1 }),
      issue({ number: 2, blockedBy: [1] }),
    ]);
    expect(graph.edges).toEqual([
      { blocker: 1, blocked: 2, kind: "needed-to-build", hotFile: false },
    ]);
  });

  it("derives the kind from the blocked ticket, not the blocker", () => {
    const graph = buildWorkGraph([
      issue({ number: 1, labels: ["shape:live-proof"] }),
      issue({ number: 2, labels: ["shape:impl"], blockedBy: [1] }),
    ]);
    expect(graph.edges[0]?.kind).toBe("needed-to-build");
  });

  it("gives one edge per blocker, from each blocker to the ticket it blocks", () => {
    const graph = buildWorkGraph([
      issue({ number: 1 }),
      issue({ number: 2 }),
      issue({ number: 3, blockedBy: [1, 2] }),
    ]);
    expect(graph.edges).toEqual([
      { blocker: 1, blocked: 3, kind: "needed-to-build", hotFile: false },
      { blocker: 2, blocked: 3, kind: "needed-to-build", hotFile: false },
    ]);
  });

  it("keeps one edge when a blocker is named twice", () => {
    const graph = buildWorkGraph([
      issue({ number: 1 }),
      issue({ number: 2, blockedBy: [1, 1] }),
    ]);
    expect(graph.edges).toHaveLength(1);
  });
});

describe("buildWorkGraph spec flag", () => {
  it("marks an issue labelled spec, and leaves the other issues unmarked", () => {
    const graph = buildWorkGraph([
      issue({ number: 1, labels: ["spec"] }),
      issue({ number: 2 }),
    ]);
    expect(graph.nodes.get(1)?.spec).toBe(true);
    expect(graph.nodes.get(2)?.spec).toBe(false);
  });

  it("keeps a spec issue as a node with its blocked-by edges, so the other rules still see it", () => {
    const graph = buildWorkGraph([
      issue({ number: 1, labels: ["spec"] }),
      issue({ number: 2, blockedBy: [1] }),
    ]);
    expect(graph.nodes.has(1)).toBe(true);
    expect(graph.edges).toEqual([
      { blocker: 1, blocked: 2, kind: "needed-to-build", hotFile: false },
    ]);
  });
});

describe("buildWorkGraph hot-file flag", () => {
  it("flags an edge into a ticket labelled edge:hot-file", () => {
    const graph = buildWorkGraph([
      issue({ number: 1 }),
      issue({ number: 2, labels: ["edge:hot-file"], blockedBy: [1] }),
    ]);
    expect(graph.edges[0]?.hotFile).toBe(true);
  });

  it("does not flag an edge into a ticket without the label", () => {
    const graph = buildWorkGraph([
      issue({ number: 1 }),
      issue({ number: 2, labels: ["shape:impl"], blockedBy: [1] }),
    ]);
    expect(graph.edges[0]?.hotFile).toBe(false);
  });

  it("leaves the kind unchanged on a hot-file edge", () => {
    const graph = buildWorkGraph([
      issue({ number: 1 }),
      issue({
        number: 2,
        labels: ["edge:hot-file", "shape:live-proof"],
        blockedBy: [1],
      }),
    ]);
    expect(graph.edges[0]).toEqual({
      blocker: 1,
      blocked: 2,
      kind: "needed-to-prove",
      hotFile: true,
    });
  });
});

describe("buildWorkGraph input checks", () => {
  it("refuses an edge that names an issue missing from the list, naming it", () => {
    expect(() =>
      buildWorkGraph([issue({ number: 2, blockedBy: [1] })]),
    ).toThrow(/#1/);
  });

  it("refuses the same issue listed twice, naming it", () => {
    expect(() =>
      buildWorkGraph([issue({ number: 3 }), issue({ number: 3 })]),
    ).toThrow(/#3/);
  });

  it("leaves its input unchanged", () => {
    const input = [
      issue({ number: 1, labels: ["shape:contract"] }),
      issue({ number: 2, labels: ["shape:impl"], blockedBy: [1] }),
    ];
    const before = JSON.stringify(input);
    buildWorkGraph(input);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("gives the same graph for the same input", () => {
    const input = [
      issue({ number: 1, labels: ["shape:decision"] }),
      issue({ number: 2, labels: ["shape:impl"], blockedBy: [1] }),
    ];
    expect(buildWorkGraph(input)).toEqual(buildWorkGraph(input));
  });
});

describe("buildWorkGraph refusals", () => {
  it.each([
    ["lists an issue twice", [issue({ number: 3 }), issue({ number: 3 })]],
    [
      "is blocked by an issue it was not given",
      [issue({ number: 2, blockedBy: [9] })],
    ],
    [
      "carries two shape labels",
      [issue({ number: 4, labels: ["shape:impl", "shape:contract"] })],
    ],
    [
      "carries a shape label that is not a shape",
      [issue({ number: 5, labels: ["shape:bogus"] })],
    ],
    [
      "carries two product labels",
      [issue({ number: 6, labels: ["product-a", "product-b"] })],
    ],
  ] as const)("refuses an input that %s with a GraphBuildError", (_, input) => {
    expect(() => buildWorkGraph([...input])).toThrow(GraphBuildError);
  });
});
