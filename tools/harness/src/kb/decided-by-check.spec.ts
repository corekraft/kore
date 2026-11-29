// kb-check's decided-by check: each ADR number a capability lists in decided-by resolves through the ADR lookup to one ADR, or is a finding at the capability's line. The parser reads the numbers only (ADR 0193).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import { AdrDuplicateError, AdrNotFoundError } from "../adr/index.js";
import { decidedByFindings } from "./decided-by-check.js";
import type { Capability } from "./domain-capabilities.js";
import { readDomainDocuments } from "./domain-documents.js";
import type { TreeDeps } from "./findings.js";

vi.mock("./domain-documents.js", () => ({ readDomainDocuments: vi.fn() }));
vi.mock("./markdown.js", () => ({
  finding: vi.fn(
    (file: string, line: number, message: string, fix: string) => ({
      file,
      line,
      message,
      fix,
    }),
  ),
}));

const FILE = "docs/domains/knowledge/CAPABILITIES.md";
const TREE: TreeDeps = { files: () => [], read: () => null };

const capability = (decidedBy: number[], id = "kb-check"): Capability => ({
  file: FILE,
  domain: "knowledge",
  line: 6,
  id,
  title: "Knowledge health check",
  status: "built",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [2278],
  decidedBy,
  environments: new Map(),
});

/** The parser's read of the tree: these capabilities and no problems. */
function documentsHold(capabilities: Capability[]) {
  vi.mocked(readDomainDocuments).mockReturnValue({
    charters: [],
    capabilities,
    problems: [],
  });
}

beforeEach(() => {
  vi.mocked(readDomainDocuments).mockReset();
});

test("an ADR that resolves to one file is no finding, and each number is looked up in its four-digit form", async () => {
  documentsHold([capability([193, 7])]);
  const adrPath = vi.fn((number: string) =>
    Promise.resolve(`docs/decisions/${number}-x.md`),
  );

  expect(await decidedByFindings(TREE, adrPath)).toEqual([]);
  expect(readDomainDocuments).toHaveBeenCalledWith(TREE);
  expect(adrPath.mock.calls).toEqual([["0193"], ["0007"]]);
});

test("a number no ADR carries is a finding at the capability's line that names the capability and the number", async () => {
  documentsHold([capability([999])]);
  const adrPath = vi.fn(() => Promise.reject(new AdrNotFoundError("0999")));

  expect(await decidedByFindings(TREE, adrPath)).toEqual([
    {
      file: FILE,
      line: 6,
      message:
        "capability kb-check decided-by names ADR 999, which does not exist",
      fix: "name an ADR that exists under docs/decisions or docs/domains/<domain>/decisions, or remove it",
    },
  ]);
});

test("a number two files carry is a finding that lists both files", async () => {
  documentsHold([capability([193])]);
  const paths = [
    "docs/decisions/0193-a.md",
    "docs/domains/knowledge/decisions/0193-b.md",
  ];
  const adrPath = vi.fn(() =>
    Promise.reject(new AdrDuplicateError("0193", paths)),
  );

  expect(await decidedByFindings(TREE, adrPath)).toEqual([
    {
      file: FILE,
      line: 6,
      message: `capability kb-check decided-by names ADR 193, which is in more than one file: ${paths.join(", ")}`,
      fix: "renumber one so each ADR number names one file",
    },
  ]);
});

test("a number longer than four digits is a finding and is never looked up", async () => {
  documentsHold([capability([12345])]);
  const adrPath = vi.fn(() => Promise.resolve("never"));

  expect(await decidedByFindings(TREE, adrPath)).toEqual([
    expect.objectContaining({
      message:
        "capability kb-check decided-by names 12345, which is not an ADR number",
      fix: "give an ADR's number of up to four digits, such as decided-by: [193]",
    }),
  ]);
  expect(adrPath).not.toHaveBeenCalled();
});

test("each capability is checked, and a capability with no decided-by looks nothing up", async () => {
  documentsHold([capability([]), capability([1], "kb-links")]);
  const adrPath = vi.fn(() => Promise.reject(new AdrNotFoundError("0001")));

  const found = await decidedByFindings(TREE, adrPath);

  expect(found.map((item) => item.message)).toEqual([
    "capability kb-links decided-by names ADR 1, which does not exist",
  ]);
  expect(adrPath).toHaveBeenCalledTimes(1);
});

test("a lookup failure that is not an ADR error propagates, since it is a bug and not a finding", async () => {
  documentsHold([capability([193])]);
  const broken = new Error("EACCES");

  await expect(
    decidedByFindings(TREE, () => Promise.reject(broken)),
  ).rejects.toBe(broken);
});
