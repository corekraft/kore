// The ownership check over the charters' owns: globs. Two charters claiming one tracked file is an error; an unowned file, and a code domain whose files two charters own, are warnings (ADR 0193). The glob matcher is mocked, so each case states the matches it assumes (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import { matchesGlob } from "node:path";
import type { Charter, DomainDocuments } from "./domain-documents.js";
import { ownershipCheck } from "./ownership-check.js";

vi.mock("node:path", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:path")>()),
  matchesGlob: vi.fn(),
}));

const ALPHA = "docs/domains/alpha/CHARTER.md";
const BETA = "docs/domains/beta/CHARTER.md";
const PLATFORM = "docs/domains/context-map.md";

const UNOWNED_FIX = "add a glob for it to a charter's owns:";
const OVERLAP_FIX =
  "keep the file in one charter's owns: and remove the glob that claims it from the other";
const STRADDLE_FIX =
  "split the code domain, or adjust the owns: globs so one charter owns all of it";

/** A fake of node's matchesGlob: a `dir/**` glob matches files under dir, any other glob matches only itself. */
function fakeGlob(path: string, pattern: string): boolean {
  return pattern.endsWith("/**")
    ? path.startsWith(`${pattern.slice(0, -3)}/`)
    : path === pattern;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(matchesGlob).mockImplementation(fakeGlob);
});

const charter = (file: string, domain: string, owns: string[]): Charter => ({
  file,
  domain,
  owns,
});

/** Runs the check over the charters and tracked paths, as the domain checks do. */
const check = (charters: Charter[], files: string[]) => {
  const documents: DomainDocuments = {
    charters,
    capabilities: [],
    problems: [],
  };
  return ownershipCheck({ documents, files });
};

test("a tracked file two charters both own is an error naming both charters and the file", () => {
  const result = check(
    [
      charter(ALPHA, "alpha", ["docs/**"]),
      charter(BETA, "beta", ["docs/shared.md"]),
    ],
    ["docs/shared.md"],
  );
  expect(result).toEqual({
    findings: [
      {
        file: "docs/shared.md",
        line: 1,
        message: `docs/shared.md is owned by more than one charter: ${ALPHA} and ${BETA}`,
        fix: OVERLAP_FIX,
      },
    ],
    warnings: [],
  });
});

test("a file the platform charter and a domain both own names the context map as one of the owners", () => {
  const result = check(
    [
      charter(PLATFORM, "platform", ["AGENTS.md"]),
      charter(ALPHA, "alpha", ["AGENTS.md"]),
    ],
    ["AGENTS.md"],
  );
  expect(result.findings).toEqual([
    expect.objectContaining({
      file: "AGENTS.md",
      message: `AGENTS.md is owned by more than one charter: ${PLATFORM} and ${ALPHA}`,
    }),
  ]);
  expect(result.warnings).toEqual([]);
});

test("a file one charter owns through two of its globs is neither an error nor a warning", () => {
  const result = check(
    [charter(ALPHA, "alpha", ["docs/**", "docs/shared.md"])],
    ["docs/shared.md"],
  );
  expect(result).toEqual({ findings: [], warnings: [] });
});

test("a tracked file no charter owns is a warning, never an error", () => {
  const result = check(
    [charter(ALPHA, "alpha", ["docs/other.md"])],
    ["docs/orphan.md"],
  );
  expect(result).toEqual({
    findings: [],
    warnings: [
      {
        file: "docs/orphan.md",
        line: 1,
        message: "docs/orphan.md is owned by no charter",
        fix: UNOWNED_FIX,
      },
    ],
  });
});

test("a code domain whose files two charters own is a warning naming the code domain and both charters", () => {
  const result = check(
    [
      charter(ALPHA, "alpha", ["tools/harness/src/kb/a.ts"]),
      charter(BETA, "beta", ["tools/harness/src/kb/b.ts"]),
    ],
    ["tools/harness/src/kb/a.ts", "tools/harness/src/kb/b.ts"],
  );
  expect(result).toEqual({
    findings: [],
    warnings: [
      {
        file: "tools/harness/src/kb",
        line: 1,
        message: `code domain tools/harness/src/kb has files owned by more than one charter: ${ALPHA} and ${BETA}`,
        fix: STRADDLE_FIX,
      },
    ],
  });
});

test("a code domain one charter owns in full is not a warning, though its unowned file still is", () => {
  const result = check(
    [charter(ALPHA, "alpha", ["tools/harness/src/kb/a.ts"])],
    ["tools/harness/src/kb/a.ts", "tools/harness/src/kb/c.ts"],
  );
  expect(result).toEqual({
    findings: [],
    warnings: [
      {
        file: "tools/harness/src/kb/c.ts",
        line: 1,
        message: "tools/harness/src/kb/c.ts is owned by no charter",
        fix: UNOWNED_FIX,
      },
    ],
  });
});

test("paths that are not inside a tool's src folder never form a code domain", () => {
  const result = check(
    [
      charter(ALPHA, "alpha", ["docs/a/x.md", "tools/harness/src/main.ts"]),
      charter(BETA, "beta", ["docs/a/y.md", "tools/harness/src/other.ts"]),
    ],
    [
      "docs/a/x.md",
      "docs/a/y.md",
      "tools/harness/src/main.ts",
      "tools/harness/src/other.ts",
    ],
  );
  expect(result).toEqual({ findings: [], warnings: [] });
});

test("with no charter, each tracked file is one unowned warning and no error is reported", () => {
  const result = check([], ["docs/a.md", "tools/harness/src/kb/x.ts"]);
  expect(result).toEqual({
    findings: [],
    warnings: [
      {
        file: "docs/a.md",
        line: 1,
        message: "docs/a.md is owned by no charter",
        fix: UNOWNED_FIX,
      },
      {
        file: "tools/harness/src/kb/x.ts",
        line: 1,
        message: "tools/harness/src/kb/x.ts is owned by no charter",
        fix: UNOWNED_FIX,
      },
    ],
  });
});
