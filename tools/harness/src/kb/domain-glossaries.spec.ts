// readGlossaries: each domain's GLOSSARY.md is read in path order, with its domain and its terms; other files are not read, and an unreadable glossary is skipped. The term reader is mocked, so each case states the terms it assumes (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import { readGlossaries } from "./domain-glossaries.js";
import type { TreeDeps } from "./findings.js";
import { termsOf } from "./glossary-terms.js";

vi.mock("./glossary-terms.js", () => ({
  termsOf: vi.fn(),
}));

const IMAGES = "docs/domains/images/GLOSSARY.md";
const APP_RELEASE = "docs/domains/app-release/GLOSSARY.md";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(termsOf).mockReturnValue([{ term: "Candidate", line: 3 }]);
});

/** A fake tree: each path maps to its text, and a path mapped to null cannot be read. */
const treeOf = (docs: Record<string, string | null>): TreeDeps => ({
  files: () => Object.keys(docs),
  read: (path) => docs[path] ?? null,
});

test("each domain glossary is read in path order, with its domain and the terms its text defines", () => {
  const deps = treeOf({
    [IMAGES]: "**Candidate**:",
    [APP_RELEASE]: "**Candidate**:",
  });
  expect(readGlossaries(deps)).toEqual([
    {
      file: APP_RELEASE,
      domain: "app-release",
      terms: [{ term: "Candidate", line: 3 }],
    },
    {
      file: IMAGES,
      domain: "images",
      terms: [{ term: "Candidate", line: 3 }],
    },
  ]);
  expect(termsOf).toHaveBeenCalledWith("**Candidate**:");
});

test("a file that is not a domain's GLOSSARY.md is not read, including the root glossary and a decision in a domain", () => {
  const deps = treeOf({
    "GLOSSARY.md": "**Term**:",
    "docs/domains/images/decisions/0001-x.md": "**Term**:",
    "docs/domains/images/CHARTER.md": "**Term**:",
    "docs/domains/images/nested/GLOSSARY.md": "**Term**:",
  });
  expect(readGlossaries(deps)).toEqual([]);
  expect(termsOf).not.toHaveBeenCalled();
});

test("a glossary the tree cannot read is skipped, and the others are still read", () => {
  const deps = treeOf({
    [IMAGES]: null,
    [APP_RELEASE]: "**Candidate**:",
  });
  expect(readGlossaries(deps)).toEqual([
    {
      file: APP_RELEASE,
      domain: "app-release",
      terms: [{ term: "Candidate", line: 3 }],
    },
  ]);
  expect(termsOf).toHaveBeenCalledTimes(1);
});

test("a glossary with no definitions is still a glossary, with no terms", () => {
  vi.mocked(termsOf).mockReturnValue([]);
  expect(readGlossaries(treeOf({ [IMAGES]: "# Images\n" }))).toEqual([
    { file: IMAGES, domain: "images", terms: [] },
  ]);
});
