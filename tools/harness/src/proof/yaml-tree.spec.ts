import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FlowScanner } from "./yaml-flow-scanner.js";
import { isBlank, isInline, type Scanner, unquote } from "./yaml-scanner.js";
import { Reader } from "./yaml-tree.js";
import type { YamlNode } from "./yaml-tree.js";

vi.mock("./yaml-scanner.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./yaml-scanner.js")>()),
  isBlank: vi.fn(),
  isInline: vi.fn(),
  unquote: vi.fn(),
}));

function readerOver(text: string) {
  const lineEnd = (at: number): number => {
    const found = text.indexOf("\n", at);
    return found === -1 ? text.length : found;
  };
  const scan = {
    text,
    fail: vi.fn((at: number, what: string): never => {
      throw new Error(`${at}: ${what}`);
    }),
    charAt: vi.fn((at: number) => text.charAt(at)),
    lineEnd: vi.fn(lineEnd),
    nextLine: vi.fn((at: number) => {
      const end = lineEnd(at);
      return end >= text.length ? text.length : end + 1;
    }),
    column: vi.fn((at: number) =>
      at === 0 ? 0 : at - (text.lastIndexOf("\n", at - 1) + 1),
    ),
    skipInline: vi.fn((at: number) => {
      let i = at;
      while (text.charAt(i) === " " || text.charAt(i) === "\t") {
        i++;
      }
      return i;
    }),
    skipTrivia: vi.fn((): number => text.length),
    markerAt: vi.fn((): boolean => false),
    isSeqItem: vi.fn((): boolean => false),
    emptyAt: vi.fn((at: number) => ({
      node: { kind: "scalar" as const, raw: "", span: { start: at, end: at } },
      end: at,
    })),
    scalarBetween: vi.fn((start: number, end: number) => ({
      node: {
        kind: "scalar" as const,
        raw: text.slice(start, end),
        span: { start, end },
      },
      end,
    })),
    quotedEnd: vi.fn((): number => {
      throw new Error("quotedEnd is not expected in this case");
    }),
    plainEndOnLine: vi.fn((): number => {
      throw new Error("plainEndOnLine is not expected in this case");
    }),
  } satisfies Omit<Scanner, "lineStart">;
  const flow = {
    flowNode: vi.fn(),
  } satisfies Pick<FlowScanner, "flowNode">;
  return { scan, flow, reader: new Reader(scan, flow) };
}

beforeEach(() => {
  vi.mocked(isBlank).mockImplementation((ch) =>
    ["", " ", "\t", "\n", "\r"].includes(ch),
  );
  vi.mocked(isInline).mockImplementation((ch) => ch === " " || ch === "\t");
  vi.mocked(unquote).mockImplementation((raw) => raw.trim());
});

describe("Reader reads an empty text as an empty scalar at its end", () => {
  it("returns the scanner's empty scalar at position zero", () => {
    const { scan, reader } = readerOver("");

    expect(reader.document()).toEqual({
      kind: "scalar",
      raw: "",
      span: { start: 0, end: 0 },
    });
    expect(scan.emptyAt).toHaveBeenCalledWith(0);
  });
});

describe("Reader hands a flow value to the flow scanner and keeps the node it returns", () => {
  it("returns the flow node, and asks the flow scanner to read the value at its position", () => {
    const { scan, flow, reader } = readerOver("[a]");
    const seq: YamlNode = { kind: "seq", items: [] };
    flow.flowNode.mockReturnValue({ node: seq, end: 3 });
    scan.skipTrivia.mockReturnValueOnce(0).mockReturnValueOnce(3);

    expect(reader.document()).toBe(seq);
    expect(flow.flowNode).toHaveBeenCalledWith(0);
  });
});

describe("Reader refuses a value it does not read, naming the position the scanner fails at", () => {
  it("refuses an anchor at the start of a value, and never reads past it", () => {
    const { scan, reader } = readerOver("a: &x\n");
    scan.skipTrivia.mockReturnValueOnce(0);

    expect(() => reader.document()).toThrow("3: uses an anchor");
    expect(scan.fail).toHaveBeenCalledWith(3, "uses an anchor");
  });
});
