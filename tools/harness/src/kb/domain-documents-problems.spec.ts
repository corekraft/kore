// readDomainDocuments' own problems: a capability id that two files define, the files it reads, and a document with no front matter. Every parser is mocked; each field's problems are tested in that parser's own unit spec (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import { readCapability } from "./domain-capabilities.js";
import { readDomainDocuments } from "./domain-documents.js";
import {
  documentProblems,
  entriesOf,
  listOf,
  type Entry,
} from "./domain-frontmatter.js";
import type { TreeDeps } from "./findings.js";
import {
  CAPABILITIES,
  CHARTER,
  CONTEXT_MAP,
  capabilityRecord,
  tree,
} from "./domain-fixtures.js";
import type { Flow } from "./flow-value.js";
import { finding } from "./markdown.js";

vi.mock("./domain-capabilities.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./domain-capabilities.js")>()),
  readCapability: vi.fn(),
}));
vi.mock("./domain-frontmatter.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./domain-frontmatter.js")>()),
  documentProblems: vi.fn(() => []),
  entriesOf: vi.fn(),
  listOf: vi.fn(),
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

beforeEach(() => {
  vi.clearAllMocks();
});

const entry = (key: string, line: number): Entry => ({ key, line, text: "" });

const frontMatter = (...entries: Entry[]): Map<string, Entry> =>
  new Map(entries.map((item) => [item.key, item]));

test("a capability id another domain already uses is a problem on the later file, and both records are kept", () => {
  const other = "docs/domains/telemetry/CAPABILITIES.md";
  vi.mocked(entriesOf).mockImplementation((file) =>
    file === CAPABILITIES || file === other
      ? frontMatter(entry("capabilities", 6))
      : null,
  );
  vi.mocked(listOf).mockReturnValue([new Map<string, Flow>()]);
  vi.mocked(readCapability).mockImplementation((file, domain) => ({
    capability: capabilityRecord(file, domain, "kb-check"),
    problems: [],
  }));

  const result = readDomainDocuments(tree({ [CAPABILITIES]: "", [other]: "" }));

  expect(result.capabilities.map((record) => record.file)).toEqual([
    CAPABILITIES,
    other,
  ]);
  expect(result.problems).toEqual([
    {
      file: other,
      line: 6,
      message:
        "capability kb-check is already defined in docs/domains/knowledge/CAPABILITIES.md",
      fix: "give each capability an id no other domain uses",
    },
  ]);
});

test("only charter, capability list and context map files are read, in path order", () => {
  const deps: TreeDeps = {
    files: () => [
      "docs/domains/knowledge/decisions/0001-x.md",
      CHARTER,
      CONTEXT_MAP,
      "docs/domains/knowledge/GLOSSARY.md",
      CAPABILITIES,
    ],
    read: () => "",
  };
  vi.mocked(entriesOf).mockReturnValue(null);
  readDomainDocuments(deps);
  expect(vi.mocked(entriesOf).mock.calls.map(([file]) => file)).toEqual([
    CONTEXT_MAP,
    CAPABILITIES,
    CHARTER,
  ]);
});

test("a document the tree cannot read is skipped, and no other file is held back by it", () => {
  const deps: TreeDeps = {
    files: () => [CHARTER, CAPABILITIES],
    read: (path) => (path === CHARTER ? null : ""),
  };
  vi.mocked(entriesOf).mockReturnValue(null);
  readDomainDocuments(deps);
  expect(vi.mocked(entriesOf).mock.calls.map(([file]) => file)).toEqual([
    CAPABILITIES,
  ]);
});

test("a document with no front matter reports that problem and nothing else is read from it", () => {
  const missing = finding(
    CHARTER,
    1,
    "frontmatter is missing",
    "start the file with a front matter block",
  );
  vi.mocked(entriesOf).mockImplementation((file, _text, problems) => {
    problems.push(missing);
    return null;
  });
  const result = readDomainDocuments(tree({ [CHARTER]: "# Knowledge\n" }));
  expect(result).toEqual({
    charters: [],
    capabilities: [],
    problems: [missing],
    adrs: new Map(),
  });
  expect(listOf).not.toHaveBeenCalled();
  expect(documentProblems).not.toHaveBeenCalled();
  expect(readCapability).not.toHaveBeenCalled();
});
