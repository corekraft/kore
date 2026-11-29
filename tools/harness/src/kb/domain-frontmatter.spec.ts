// The front matter block of a domain document: its entries, the flow lists among them, and the usual fields.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import {
  documentProblems,
  entriesOf,
  listOf,
  type Entry,
} from "./domain-frontmatter.js";
import { FlowError, parseFlow, type Flow } from "./flow-value.js";
import type { Finding } from "./markdown.js";

vi.mock("./flow-value.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flow-value.js")>()),
  parseFlow: vi.fn(),
}));
vi.mock("./markdown.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markdown.js")>()),
  finding: vi.fn(
    (file: string, line: number, message: string, fix: string) => ({
      file,
      line,
      message,
      fix,
    }),
  ),
}));

const FILE = "docs/domains/knowledge/CHARTER.md";

beforeEach(() => {
  vi.clearAllMocks();
});

const entry = (text: string): Entry => ({ key: "owns", line: 2, text });

test("a file with no front matter block is a problem, and reads no entries", () => {
  const problems: Finding[] = [];
  expect(entriesOf(FILE, "# Knowledge\n", problems)).toBeNull();
  expect(problems).toEqual([
    expect.objectContaining({ message: "frontmatter is missing" }),
  ]);
});

test("a front matter block that never closes is missing too", () => {
  const problems: Finding[] = [];
  expect(entriesOf(FILE, "---\nstatus: accepted\n", problems)).toBeNull();
  expect(problems).toHaveLength(1);
});

test("each key reads with its line, and indented lines continue its value", () => {
  const problems: Finding[] = [];
  const entries = entriesOf(
    FILE,
    "---\nstatus: accepted\nsummary: one\n  two\n---\n",
    problems,
  );
  expect(problems).toEqual([]);
  expect(entries?.get("summary")).toEqual({
    key: "summary",
    line: 3,
    text: " one\n  two",
  });
});

test("a flow value still open takes a closing bracket at column zero, not as a new key", () => {
  const problems: Finding[] = [];
  const entries = entriesOf(
    FILE,
    '---\nowns: [\n  "a/**",\n]\nstatus: accepted\n---\n',
    problems,
  );
  expect(problems).toEqual([]);
  expect(entries?.get("owns")?.text).toBe(' [\n  "a/**",\n]');
  expect(entries?.has("status")).toBe(true);
});

test("a line at column zero that is neither a key nor inside a flow value is a problem", () => {
  const problems: Finding[] = [];
  entriesOf(FILE, "---\nstatus: accepted\nstray text\n---\n", problems);
  expect(problems).toEqual([
    expect.objectContaining({
      line: 3,
      message: "frontmatter line 3 is not a key",
    }),
  ]);
});

test("a key given twice is a problem and the later value wins", () => {
  const problems: Finding[] = [];
  const entries = entriesOf(FILE, "---\nstatus: a\nstatus: b\n---\n", problems);
  expect(problems).toEqual([
    expect.objectContaining({ message: "frontmatter status appears twice" }),
  ]);
  expect(entries?.get("status")?.text).toBe(" b");
});

test("a flow list that is not written as a list is a problem, and no parse is tried", () => {
  const problems: Finding[] = [];
  expect(listOf(FILE, entry(" tools/**"), "fix it", problems)).toBeNull();
  expect(parseFlow).not.toHaveBeenCalled();
  expect(problems).toEqual([
    expect.objectContaining({
      message: "frontmatter owns is not a flow list",
      fix: "fix it",
    }),
  ]);
});

test("a list that parses returns its items", () => {
  const items: Flow = ["a/**"];
  vi.mocked(parseFlow).mockReturnValueOnce(items);
  const problems: Finding[] = [];
  expect(listOf(FILE, entry(' ["a/**"]'), "fix", problems)).toEqual(items);
  expect(parseFlow).toHaveBeenCalledWith('["a/**"]');
  expect(problems).toEqual([]);
});

test("a flow error from the parser is a problem that quotes its reason", () => {
  vi.mocked(parseFlow).mockImplementationOnce(() => {
    throw new FlowError("the list is not closed");
  });
  const problems: Finding[] = [];
  expect(listOf(FILE, entry(' ["a"'), "fix", problems)).toBeNull();
  expect(problems).toEqual([
    expect.objectContaining({
      message: "frontmatter owns is not a valid list: the list is not closed",
      fix: "fix",
    }),
  ]);
});

test("an error that is not a flow error is not swallowed", () => {
  vi.mocked(parseFlow).mockImplementationOnce(() => {
    throw new TypeError("bug");
  });
  expect(() => listOf(FILE, entry(" [1]"), "fix", [])).toThrow(TypeError);
});

test("the usual document fields are present and last-verified is a date", () => {
  const good = new Map<string, Entry>([
    ["status", { key: "status", line: 2, text: " accepted" }],
    ["summary", { key: "summary", line: 3, text: " words" }],
    ["last-verified", { key: "last-verified", line: 4, text: " 2026-11-29" }],
  ]);
  expect(documentProblems(FILE, good)).toEqual([]);

  const bad = new Map<string, Entry>([
    ["status", { key: "status", line: 2, text: " " }],
    ["last-verified", { key: "last-verified", line: 4, text: " 29/11/2026" }],
  ]);
  expect(documentProblems(FILE, bad)).toEqual([
    expect.objectContaining({ message: "frontmatter status is missing" }),
    expect.objectContaining({ message: "frontmatter summary is missing" }),
    expect.objectContaining({
      message: "frontmatter last-verified is 29/11/2026",
      line: 4,
    }),
  ]);
});
