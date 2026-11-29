import { describe, expect, it } from "vitest";
import { chainOf, type ChainGraph } from "./slots-chain.js";

/** The work graph of the spec: #1 needs #2 and #3, #2 needs #4, and #9 stands alone. */
const GRAPH: ChainGraph = {
  files: new Map([
    [1, ["src/a.ts"]],
    [2, ["src/b.ts", "src/a.ts"]],
    [3, ["src/c.ts"]],
    [4, ["src/d.ts"]],
    [9, ["src/z.ts"]],
  ]),
  edges: [
    { blocker: 2, blocked: 1 },
    { blocker: 3, blocked: 1 },
    { blocker: 4, blocked: 2 },
  ],
};

describe("chainOf: the issues, files and edges a flag's change depends on", () => {
  it("takes the flag's items and every issue they transitively wait on", () => {
    const chain = chainOf([1], GRAPH);
    expect(chain.files).toEqual([
      "src/a.ts",
      "src/b.ts",
      "src/c.ts",
      "src/d.ts",
    ]);
  });

  it("lists each edge between two issues of the chain, once, as blocker>blocked", () => {
    expect(chainOf([1], GRAPH).edges).toEqual(["#2>#1", "#3>#1", "#4>#2"]);
  });

  it("leaves out an issue no edge or file reaches", () => {
    const chain = chainOf([1], GRAPH);
    expect(chain.files).not.toContain("src/z.ts");
    expect(chain.edges).not.toContain("#9>#1");
  });

  it("gives an issue with no blocker only its own files and no edge", () => {
    expect(chainOf([9], GRAPH)).toEqual({ files: ["src/z.ts"], edges: [] });
  });

  it("ignores an item the graph does not list, instead of failing", () => {
    expect(chainOf([42], GRAPH)).toEqual({ files: [], edges: [] });
  });

  it("terminates on a cycle in the edges", () => {
    const cyclic: ChainGraph = {
      files: new Map([
        [1, ["src/a.ts"]],
        [2, ["src/b.ts"]],
      ]),
      edges: [
        { blocker: 2, blocked: 1 },
        { blocker: 1, blocked: 2 },
      ],
    };
    expect(chainOf([1], cyclic).files).toEqual(["src/a.ts", "src/b.ts"]);
  });
});
