import { describe, expect, it } from "vitest";
import { FlowScanner } from "./yaml-flow-scanner.js";
import type { MapNode, ScalarNode, SeqNode, YamlNode } from "./yaml-tree.js";

class Probe extends FlowScanner {
  flowAt(at: number): { node: YamlNode; end: number } {
    return this.flowNode(at);
  }
}

function seqOf(node: YamlNode): SeqNode {
  if (node.kind !== "seq") {
    throw new Error(`expected a sequence, got ${node.kind}`);
  }
  return node;
}

function mapOf(node: YamlNode): MapNode {
  if (node.kind !== "map") {
    throw new Error(`expected a mapping, got ${node.kind}`);
  }
  return node;
}

function rawsOf(node: YamlNode): string[] {
  return seqOf(node).items.map((item) => (item as ScalarNode).raw);
}

describe("flow scanner: collections", () => {
  it("reads a flow sequence as its items, in order", () => {
    expect(rawsOf(new Probe("[a, b, c]").flowAt(0).node)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("reads a flow mapping whose value is a nested flow sequence", () => {
    const map = mapOf(new Probe("{x: [1, 2]}").flowAt(0).node);

    expect(map.entries.map((entry) => entry.key)).toEqual(["x"]);
    expect(rawsOf(map.entries[0]!.value)).toEqual(["1", "2"]);
  });

  it("reads a key with no value as an empty scalar", () => {
    const map = mapOf(new Probe("{a}").flowAt(0).node);

    expect((map.entries[0]!.value as ScalarNode).raw).toBe("");
  });

  it("skips comments and line breaks between items", () => {
    expect(rawsOf(new Probe("[a,\n # note\n b]").flowAt(0).node)).toEqual([
      "a",
      "b",
    ]);
  });

  it("keeps a quoted item's quotes in its raw text", () => {
    expect(rawsOf(new Probe("['a b']").flowAt(0).node)).toEqual(["'a b'"]);
  });
});

describe("flow scanner: refusals", () => {
  it.each([
    ["a flow sequence with no closing bracket", "[a, b", /no closing bracket/],
    [
      "a single-pair mapping inside a flow sequence",
      "[a: b]",
      /single-pair mapping/,
    ],
    ["a repeated key in a flow mapping", "{a: 1, a: 2}", /repeats a key/],
    ["a missing item between commas", "[a,,b]", /missing item/],
  ])("refuses %s, naming the cause", (_, text, message) => {
    expect(() => new Probe(text).flowAt(0)).toThrow(message);
  });
});
