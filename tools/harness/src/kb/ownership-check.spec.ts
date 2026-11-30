// The ownership check over the charters' owns: globs. Two charters claiming one tracked file is an error; the unowned files are one summary warning per run, and a code domain whose files two charters own is a warning of its own (ADR 0193). The glob matcher is mocked, so each case states the matches it assumes (ADR 0098).
// ADR: 0193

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

const DETAIL_FIX = "add a glob for it to a charter's owns:";
const SUMMARY_FIX =
  "add a glob for each to a charter's owns: (harness hook kb-check --list-unowned names every file)";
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
  return ownershipCheck({ documents, files, glossaries: [] });
};

/** The per-file line for an unowned path, which only --list-unowned prints. */
const detailOf = (file: string) => ({
  file,
  line: 1,
  message: `${file} is owned by no charter`,
  fix: DETAIL_FIX,
});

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
    details: [],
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
  expect(result).toEqual({ findings: [], warnings: [], details: [] });
});

test("a tracked file no charter owns is one summary warning, with its own line kept for --list-unowned", () => {
  const result = check(
    [charter(ALPHA, "alpha", ["docs/other.md"])],
    ["docs/orphan.md"],
  );
  expect(result).toEqual({
    findings: [],
    warnings: [
      {
        file: ".",
        line: 1,
        message:
          "1 tracked file is owned by no charter, by top-level directory: docs 1; example: docs/orphan.md",
        fix: SUMMARY_FIX,
      },
    ],
    details: [detailOf("docs/orphan.md")],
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
    details: [],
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
        file: ".",
        line: 1,
        message:
          "1 tracked file is owned by no charter, by top-level directory: tools 1; example: tools/harness/src/kb/c.ts",
        fix: SUMMARY_FIX,
      },
    ],
    details: [detailOf("tools/harness/src/kb/c.ts")],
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
  expect(result).toEqual({ findings: [], warnings: [], details: [] });
});

test("the unowned files of a run are counted by top-level directory, root files as (root), busiest first", () => {
  const result = check(
    [],
    ["README.md", "docs/a.md", "docs/b.md", "tools/harness/src/kb/x.ts"],
  );
  expect(result.warnings).toEqual([
    {
      file: ".",
      line: 1,
      message:
        "4 tracked files are owned by no charter, by top-level directory: docs 2, (root) 1, tools 1; examples: README.md, docs/a.md, docs/b.md, tools/harness/src/kb/x.ts",
      fix: SUMMARY_FIX,
    },
  ]);
  expect(result.details).toEqual([
    detailOf("README.md"),
    detailOf("docs/a.md"),
    detailOf("docs/b.md"),
    detailOf("tools/harness/src/kb/x.ts"),
  ]);
});

test("the summary names at most 20 example paths, but every unowned file keeps its own line", () => {
  const files = Array.from(
    { length: 25 },
    (_, index) => `docs/f${String(index).padStart(2, "0")}.md`,
  );
  const result = check([], files);
  const examples = files.slice(0, 20).join(", ");
  expect(result.warnings).toEqual([
    expect.objectContaining({
      message: `25 tracked files are owned by no charter, by top-level directory: docs 25; examples: ${examples}`,
    }),
  ]);
  expect(result.warnings[0]?.message).not.toContain("docs/f20.md");
  expect(result.details).toHaveLength(25);
});

test("with every tracked file owned, there is no summary and no detail", () => {
  const result = check(
    [charter(ALPHA, "alpha", ["docs/**"])],
    ["docs/a.md", "docs/b.md"],
  );
  expect(result).toEqual({ findings: [], warnings: [], details: [] });
});

test("a glob is never matched against a path outside its literal prefix, so the check does not compile every glob for every file", () => {
  check(
    [
      charter(ALPHA, "alpha", ["tools/kore/src/a/**"]),
      charter(BETA, "beta", ["**/*.md", "docs/{x,y}.md"]),
    ],
    ["tools/kore/src/a/one.ts", "docs/x.md"],
  );
  expect(vi.mocked(matchesGlob).mock.calls).toEqual([
    ["tools/kore/src/a/one.ts", "tools/kore/src/a/**"],
    ["tools/kore/src/a/one.ts", "**/*.md"],
    ["docs/x.md", "**/*.md"],
    ["docs/x.md", "docs/{x,y}.md"],
  ]);
});
