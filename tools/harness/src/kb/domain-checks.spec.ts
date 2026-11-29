// The domain-checks entry point: every check reads the same documents, glossaries and sorted tracked paths, its findings, warnings and details come back apart, and the ownership check and the capability and glossary check are the ones registered (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import { capabilityGlossaryCheck } from "./capability-glossary-check.js";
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
import { readGlossaries, type Glossary } from "./domain-glossaries.js";
import type { TreeDeps } from "./findings.js";
import { ownershipCheck } from "./ownership-check.js";

vi.mock("./capability-glossary-check.js", () => ({
  capabilityGlossaryCheck: vi.fn(),
}));
vi.mock("./domain-documents.js", () => ({
  readDomainDocuments: vi.fn(),
}));
vi.mock("./domain-glossaries.js", () => ({
  readGlossaries: vi.fn(),
}));
vi.mock("./ownership-check.js", () => ({
  ownershipCheck: vi.fn(),
}));

const DOCUMENTS: DomainDocuments = {
  charters: [],
  capabilities: [],
  problems: [],
};
const GLOSSARIES: Glossary[] = [
  { file: "docs/domains/a/GLOSSARY.md", domain: "a", terms: [] },
];
const FINDING = { file: "a.md", line: 1, message: "f", fix: "fix f" };
const WARNING = { file: "b.md", line: 1, message: "w", fix: "fix w" };
const DETAIL = { file: "c.md", line: 1, message: "d", fix: "fix d" };
const NOTHING = { findings: [], warnings: [], details: [] };
const deps: TreeDeps = {
  files: () => ["b.md", "a.md"],
  read: () => "",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readDomainDocuments).mockReturnValue(DOCUMENTS);
  vi.mocked(readGlossaries).mockReturnValue(GLOSSARIES);
  vi.mocked(capabilityGlossaryCheck).mockReturnValue(NOTHING);
});

test("with no check, the report is empty and no domain document or glossary is read", () => {
  expect(domainReport(deps, [])).toEqual({
    findings: [],
    warnings: [],
    details: [],
  });
  expect(readDomainDocuments).not.toHaveBeenCalled();
  expect(readGlossaries).not.toHaveBeenCalled();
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
  expect(readGlossaries).toHaveBeenCalledTimes(1);
  expect(first).toHaveBeenCalledWith({
    documents: DOCUMENTS,
    files: ["a.md", "b.md"],
    glossaries: GLOSSARIES,
  });
});

test("the ownership check is a registered check: its findings, and its warnings and details, are reported apart", () => {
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
    glossaries: GLOSSARIES,
  });
});

test("the capability and glossary check is a registered check: its findings are reported with the ownership check's", () => {
  vi.mocked(ownershipCheck).mockReturnValue(NOTHING);
  vi.mocked(capabilityGlossaryCheck).mockReturnValue({
    findings: [FINDING],
    warnings: [],
    details: [],
  });
  expect(domainFindings(deps)).toEqual([FINDING]);
  expect(capabilityGlossaryCheck).toHaveBeenCalledWith({
    documents: DOCUMENTS,
    files: ["a.md", "b.md"],
    glossaries: GLOSSARIES,
  });
});
