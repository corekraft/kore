import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlowScanner, type FlowSource } from "./yaml-flow-scanner.js";
import { isBlank, unquote, type Parsed } from "./yaml-scanner.js";
import type { ScalarNode, YamlNode } from "./yaml-tree.js";

vi.mock("./yaml-scanner.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./yaml-scanner.js")>()),
  isBlank: vi.fn(),
  unquote: vi.fn(),
}));

function scalar(text: string, start: number, end: number): Parsed<ScalarNode> {
  return {
    node: { kind: "scalar", raw: text.slice(start, end), span: { start, end } },
    end,
  };
}

function scannerOver(text: string) {
  return {
    text,
    charAt: vi.fn((at: number) => text.charAt(at)),
    lineEnd: vi.fn((at: number) => {
      const found = text.indexOf("\n", at);
      return found === -1 ? text.length : found;
    }),
    quotedEnd: vi.fn((at: number) => text.indexOf(text.charAt(at), at + 1) + 1),
    scalarBetween: vi.fn((start: number, end: number) =>
      scalar(text, start, end),
    ),
    emptyAt: vi.fn((at: number) => scalar(text, at, at)),
    fail: vi.fn((at: number, what: string): never => {
      throw new Error(`${at}: ${what}`);
    }),
  };
}

function flowOf(text: string): {
  scan: ReturnType<typeof scannerOver>;
  read: () => YamlNode;
} {
  const scan = scannerOver(text);
  const source: FlowSource = scan;
  return { scan, read: () => new FlowScanner(source).flowNode(0).node };
}

function scalarRawOf(node: YamlNode): string {
  if (node.kind !== "scalar") {
    throw new Error(`expected a scalar, got ${node.kind}`);
  }
  return node.raw;
}

function rawsOf(node: YamlNode): string[] {
  if (node.kind !== "seq") {
    throw new Error(`expected a sequence, got ${node.kind}`);
  }
  return node.items.map(scalarRawOf);
}

beforeEach(() => {
  vi.mocked(isBlank).mockImplementation((ch) =>
    ["", " ", "\t", "\n", "\r"].includes(ch),
  );
  vi.mocked(unquote).mockImplementation((raw) => raw.trim());
});

describe("FlowScanner reads a flow collection through the scanner it is composed with", () => {
  it("reads a flow sequence as its items, in order", () => {
    const { read } = flowOf("[a, b, c]");

    expect(rawsOf(read())).toEqual(["a", "b", "c"]);
  });

  it("reads a flow mapping whose value is a nested flow sequence", () => {
    const { read } = flowOf("{x: [1, 2]}");
    const map = read();

    if (map.kind !== "map") {
      throw new Error(`expected a mapping, got ${map.kind}`);
    }
    expect(map.entries.map((entry) => entry.key)).toEqual(["x"]);
    expect(rawsOf(map.entries[0]!.value)).toEqual(["1", "2"]);
  });

  it("reads a key with no value as an empty scalar", () => {
    const { read } = flowOf("{a}");
    const map = read();

    if (map.kind !== "map") {
      throw new Error(`expected a mapping, got ${map.kind}`);
    }
    expect(scalarRawOf(map.entries[0]!.value)).toBe("");
  });

  it("skips comments and line breaks between items", () => {
    const { read } = flowOf("[a,\n # note\n b]");

    expect(rawsOf(read())).toEqual(["a", "b"]);
  });

  it("keeps a quoted item's quotes in the raw text it asks the scanner for", () => {
    const { scan, read } = flowOf("['a b']");

    expect(rawsOf(read())).toEqual(["'a b'"]);
    expect(scan.quotedEnd).toHaveBeenCalledWith(1);
    expect(scan.scalarBetween).toHaveBeenCalledWith(1, 6);
  });

  it("refuses a flow item that uses an anchor, naming the position and the cause", () => {
    const { scan, read } = flowOf("[&a]");

    expect(read).toThrow("1: uses an anchor");
    expect(scan.fail).toHaveBeenCalledWith(1, "uses an anchor");
  });
});

describe("FlowScanner refusals name the position and the cause it asks the scanner to fail with", () => {
  it.each([
    [
      "a flow sequence with no closing bracket",
      "[a, b",
      0,
      "has a flow collection with no closing bracket",
    ],
    [
      "a single-pair mapping inside a flow sequence",
      "[a: b]",
      0,
      "has a single-pair mapping inside a flow sequence",
    ],
    ["a repeated key in a flow mapping", "{a: 1, a: 2}", 7, "repeats a key"],
    [
      "a missing item between commas",
      "[a,,b]",
      3,
      "has a flow collection with a missing item",
    ],
    [
      "a flow mapping with no closing brace",
      "{a: 1",
      0,
      "has a flow collection with no closing brace",
    ],
  ])("refuses %s", (_, text, at, what) => {
    const { scan, read } = flowOf(text);

    expect(read).toThrow(`${at}: ${what}`);
    expect(scan.fail).toHaveBeenCalledWith(at, what);
  });
});
