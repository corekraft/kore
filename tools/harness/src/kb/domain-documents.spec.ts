// readDomainDocuments' wiring: each charter's owns list and each capability map go through their parsers, and the records and problems come back. Every parser is mocked, so this spec tests only the reader's own steps (ADR 0098).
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

/** A document's front matter as the entries parser returns it. */
const frontMatter = (...entries: Entry[]): Map<string, Entry> =>
  new Map(entries.map((item) => [item.key, item]));

/** Makes the entries parser read each listed file's front matter; an unlisted file has none. */
const parsesTo = (byFile: Record<string, Map<string, Entry>>) =>
  vi.mocked(entriesOf).mockImplementation((file) => byFile[file] ?? null);

test("a charter's owns list is read as a list and keyed by its domain folder", () => {
  parsesTo({ [CHARTER]: frontMatter(entry("owns", 4)) });
  vi.mocked(listOf).mockReturnValue([
    "tools/harness/src/kb/**",
    "docs/agents/domain.md",
  ]);
  const result = readDomainDocuments(tree({ [CHARTER]: "" }));
  expect(listOf).toHaveBeenCalledWith(
    CHARTER,
    entry("owns", 4),
    expect.any(String),
    expect.any(Array),
  );
  expect(result.charters).toEqual([
    {
      file: CHARTER,
      domain: "knowledge",
      owns: ["tools/harness/src/kb/**", "docs/agents/domain.md"],
    },
  ]);
  expect(result.problems).toEqual([]);
  expect(readCapability).not.toHaveBeenCalled();
});

test("a dormant charter whose owns list is empty reads as an empty list, not a problem", () => {
  parsesTo({ [CHARTER]: frontMatter(entry("owns", 4)) });
  vi.mocked(listOf).mockReturnValue([]);
  const result = readDomainDocuments(tree({ [CHARTER]: "" }));
  expect(result.charters).toEqual([
    { file: CHARTER, domain: "knowledge", owns: [] },
  ]);
  expect(result.problems).toEqual([]);
});

test("an owns entry that is blank is reported on the owns line, and no charter is kept", () => {
  parsesTo({ [CHARTER]: frontMatter(entry("owns", 4)) });
  vi.mocked(listOf).mockReturnValue(["tools/**", " "]);
  const result = readDomainDocuments(tree({ [CHARTER]: "" }));
  expect(result.charters).toEqual([]);
  expect(result.problems).toEqual([
    expect.objectContaining({
      file: CHARTER,
      line: 4,
      message: "frontmatter owns has an entry that is not a non-empty glob",
    }),
  ]);
});

test("a charter with no owns entry reports it at line 1 and reads no list", () => {
  parsesTo({ [CHARTER]: frontMatter() });
  const result = readDomainDocuments(tree({ [CHARTER]: "" }));
  expect(listOf).not.toHaveBeenCalled();
  expect(result.charters).toEqual([]);
  expect(result.problems).toEqual([
    expect.objectContaining({
      file: CHARTER,
      line: 1,
      message: "frontmatter owns is missing",
      fix: expect.stringContaining("owns"),
    }),
  ]);
});

test("each capability map is read through readCapability with its file, domain, capabilities line and the ADRs the tree holds", () => {
  parsesTo({ [CAPABILITIES]: frontMatter(entry("capabilities", 6)) });
  const first = new Map<string, Flow>([["id", "kb-check"]]);
  const second = new Map<string, Flow>([["id", "kb-links"]]);
  const checkRecord = capabilityRecord(CAPABILITIES, "knowledge", "kb-check");
  const linksRecord = capabilityRecord(CAPABILITIES, "knowledge", "kb-links");
  vi.mocked(listOf).mockReturnValue([first, second]);
  vi.mocked(readCapability)
    .mockReturnValueOnce({ capability: checkRecord, problems: [] })
    .mockReturnValueOnce({ capability: linksRecord, problems: [] });

  const result = readDomainDocuments(tree({ [CAPABILITIES]: "" }));

  expect(readCapability).toHaveBeenNthCalledWith(
    1,
    CAPABILITIES,
    "knowledge",
    6,
    first,
    new Map(),
  );
  expect(readCapability).toHaveBeenNthCalledWith(
    2,
    CAPABILITIES,
    "knowledge",
    6,
    second,
    new Map(),
  );
  expect(result.capabilities).toEqual([checkRecord, linksRecord]);
  expect(result.problems).toEqual([]);
});

test("the ADRs in both decision folders are keyed by number with their status; other files are not ADRs", () => {
  const root = "docs/decisions/0193-each-domain.md";
  const domain = "docs/domains/knowledge/decisions/0190-a-domain.md";
  const result = readDomainDocuments(
    tree({
      [root]: "---\nstatus: accepted\nsummary: x\n---\n\n# ADR 0193\n",
      [domain]: "---\nstatus: superseded\nsummary: x\n---\n\n# ADR 0190\n",
      "docs/decisions/notes.md": "---\nstatus: accepted\n---\n",
    }),
  );
  expect(result.adrs).toEqual(
    new Map([
      [193, "accepted"],
      [190, "superseded"],
    ]),
  );
});

test("a capability that readCapability refuses is left out, and its problems are kept", () => {
  parsesTo({ [CAPABILITIES]: frontMatter(entry("capabilities", 6)) });
  vi.mocked(listOf).mockReturnValue([new Map<string, Flow>()]);
  const refusal = finding(
    CAPABILITIES,
    6,
    "status shipped is not on the capability ladder",
    "use one of decided, contract, built, proven, live",
  );
  vi.mocked(readCapability).mockReturnValueOnce({
    capability: null,
    problems: [refusal],
  });
  const result = readDomainDocuments(tree({ [CAPABILITIES]: "" }));
  expect(result.capabilities).toEqual([]);
  expect(result.problems).toEqual([refusal]);
});

test("a capabilities item that is not a map is reported at the capabilities line and never read", () => {
  parsesTo({ [CAPABILITIES]: frontMatter(entry("capabilities", 6)) });
  vi.mocked(listOf).mockReturnValue(["kb-check"]);
  const result = readDomainDocuments(tree({ [CAPABILITIES]: "" }));
  expect(readCapability).not.toHaveBeenCalled();
  expect(result.capabilities).toEqual([]);
  expect(result.problems).toEqual([
    expect.objectContaining({
      file: CAPABILITIES,
      line: 6,
      message: "frontmatter capabilities has an entry that is not a map",
    }),
  ]);
});

test("a document's usual-field problems are reported with its file", () => {
  parsesTo({ [CHARTER]: frontMatter(entry("owns", 4)) });
  vi.mocked(listOf).mockReturnValue([]);
  const missing = finding(
    CHARTER,
    2,
    "frontmatter status is missing",
    "write status",
  );
  vi.mocked(documentProblems).mockReturnValueOnce([missing]);
  const result = readDomainDocuments(tree({ [CHARTER]: "" }));
  expect(documentProblems).toHaveBeenCalledWith(
    CHARTER,
    frontMatter(entry("owns", 4)),
  );
  expect(result.problems).toEqual([missing]);
});

test("the context map's owns list is read as the platform charter, not as a domain", () => {
  parsesTo({ [CONTEXT_MAP]: frontMatter(entry("owns", 8)) });
  vi.mocked(listOf).mockReturnValue(["AGENTS.md", "docs/decisions/**"]);
  const result = readDomainDocuments(tree({ [CONTEXT_MAP]: "" }));
  expect(listOf).toHaveBeenCalledWith(
    CONTEXT_MAP,
    entry("owns", 8),
    expect.any(String),
    expect.any(Array),
  );
  expect(result.charters).toEqual([
    {
      file: CONTEXT_MAP,
      domain: "platform",
      owns: ["AGENTS.md", "docs/decisions/**"],
    },
  ]);
  expect(result.problems).toEqual([]);
  expect(readCapability).not.toHaveBeenCalled();
});
