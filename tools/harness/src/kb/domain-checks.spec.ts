// The domain-checks entry point: every check reads the same documents and sorted tracked paths, its findings, warnings and details come back apart, and the ownership check is the one registered (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import {
  domainFindings,
  domainReport,
  domainWarnings,
  type DomainCheck,
} from "./domain-checks.js";
import {
  readDomainDocuments,
  type DomainDocuments,
} from "./domain-documents.js";
import type { TreeDeps } from "./findings.js";
import { ownershipCheck } from "./ownership-check.js";

vi.mock("./domain-documents.js", () => ({
  readDomainDocuments: vi.fn(),
}));
vi.mock("./ownership-check.js", () => ({
  ownershipCheck: vi.fn(),
}));

const DOCUMENTS: DomainDocuments = {
  charters: [],
  capabilities: [],
  problems: [],

  adrs: new Map(),
};
const FINDING = { file: "a.md", line: 1, message: "f", fix: "fix f" };
const WARNING = { file: "b.md", line: 1, message: "w", fix: "fix w" };
const DETAIL = { file: "c.md", line: 1, message: "d", fix: "fix d" };
const deps: TreeDeps = {
  files: () => ["b.md", "a.md"],
  read: () => "",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readDomainDocuments).mockReturnValue(DOCUMENTS);
});

test("with no check, the report is empty and no domain document is read", () => {
  expect(domainReport(deps, [])).toEqual({
    findings: [],
    warnings: [],
    details: [],
  });
  expect(readDomainDocuments).not.toHaveBeenCalled();
});

test("each check reads the same documents and sorted paths, and its findings, warnings and details come back apart", () => {
  const first = vi.fn<DomainCheck>(() => ({
    findings: [FINDING],
    warnings: [WARNING],
    details: [DETAIL],
  }));
  const second = vi.fn<DomainCheck>(() => ({
    findings: [{ ...FINDING, file: "e.md" }],
    warnings: [],
    details: [],
  }));
  expect(domainReport(deps, [first, second])).toEqual({
    findings: [FINDING, { ...FINDING, file: "e.md" }],
    warnings: [WARNING],
    details: [DETAIL],
  });
  expect(readDomainDocuments).toHaveBeenCalledTimes(1);
  expect(first).toHaveBeenCalledWith({
    documents: DOCUMENTS,
    files: ["a.md", "b.md"],
  });
});

test("the ownership check is the registered check: its findings, and its warnings and details, are reported apart", () => {
  vi.mocked(ownershipCheck).mockReturnValue({
    findings: [FINDING],
    warnings: [WARNING],
    details: [DETAIL],
  });
  expect(domainFindings(deps)).toEqual([FINDING]);
  expect(domainWarnings(deps)).toEqual({
    warnings: [WARNING],
    details: [DETAIL],
  });
  expect(ownershipCheck).toHaveBeenCalledWith({
    documents: DOCUMENTS,
    files: ["a.md", "b.md"],
  });
});
