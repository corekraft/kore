// The domain-checks entry point with no check registered: it reports nothing and reads no domain document (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import { domainFindings } from "./domain-checks.js";
import { readDomainDocuments } from "./domain-documents.js";
import type { TreeDeps } from "./findings.js";

vi.mock("./domain-documents.js", () => ({
  readDomainDocuments: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

test("with no domain check registered, the domain findings are empty and no domain document is read", () => {
  const deps: TreeDeps = {
    files: () => ["docs/domains/knowledge/CHARTER.md"],
    read: () => "",
  };
  expect(domainFindings(deps)).toEqual([]);
  expect(readDomainDocuments).not.toHaveBeenCalled();
});
