// Ownership read end to end: the real charter and context-map parsers, the ownership check and kb-check's report run together over fake trees, and the repository's own platform charter. Overlaps are errors; unowned files are one summary warning per run (per-file lines only with --list-unowned), and a straddling code domain is a warning of its own. None of them changes the exit status (ADR 0193). The unit specs test each part alone; this one proves they run together (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { domains } from "../../src/cli/index.js";
import { adrPathByNumber } from "../../src/adr/index.js";
import {
  findings,
  readDomainDocuments,
  run,
  type KbDeps,
  type TreeDeps,
} from "../../src/kb/index.js";
import { nodeFileSystem } from "../../src/runtime/index.js";
import { cleanGitEnv, fakeDeps, type Tree } from "../../src/testing/index.js";

const ALPHA = "docs/domains/alpha/CHARTER.md";
const BETA = "docs/domains/beta/CHARTER.md";
const CONTEXT_MAP = "docs/domains/context-map.md";

/** A charter or the context map: its front matter with the usual fields and the given owns line. */
function charterFile(owns: string): string {
  return `---
status: accepted
summary: Owns its code.
last-verified: 2026-11-29
${owns}
---

# Charter
`;
}

/** Runs kb-check over the fake tree and returns its exit status and every line it printed. */
async function kbCheck(tree: Tree, argv: string[]) {
  const lines: string[] = [];
  const status = await run(argv, fakeDeps(tree), (line) => lines.push(line));
  return { status, lines };
}

/** The lines kb-check prints as warnings, so a test asserts only the audit output it means. */
const warningsOf = (lines: string[]) =>
  lines.filter((line) => line.startsWith("warning: "));

/** The summary warning for unowned files: `warning: .:1: N tracked files ...`. */
const SUMMARY =
  /^warning: \.:1: (\d+) tracked files? (?:is|are) owned by no charter/;
/** One per-file unowned line, which only --list-unowned prints. */
const DETAIL = /^warning: \S+:1: \S+ is owned by no charter; add a glob for it/;

const SUMMARY_FIX =
  "add a glob for each to a charter's owns: (harness hook kb-check --list-unowned names every file)";

it("two charters that own one file make kb-check fail under --strict, naming both charters and the file", async () => {
  const tree: Tree = {
    "docs/index.md": "",
    [CONTEXT_MAP]: charterFile(`owns: ["docs/index.md"]`),
    [ALPHA]: charterFile(`owns: ["docs/shared.md"]`),
    [BETA]: charterFile(`owns: ["docs/shared.md"]`),
    "docs/shared.md": "# Shared\n",
  };
  const { status, lines } = await kbCheck(tree, ["--strict"]);
  expect(status).toBe(1);
  expect(lines).toContain(
    `docs/shared.md:1: docs/shared.md is owned by more than one charter: ${ALPHA} and ${BETA}; keep the file in one charter's owns: and remove the glob that claims it from the other`,
  );
});

it("an unowned file and a straddling code domain are warnings: kb-check exits 0 under --strict and says so", async () => {
  const tree: Tree = {
    "docs/index.md": "",
    [CONTEXT_MAP]: charterFile(`owns: ["docs/index.md", "${CONTEXT_MAP}"]`),
    [ALPHA]: charterFile(`owns: ["${ALPHA}", "tools/harness/src/kb/a.ts"]`),
    [BETA]: charterFile(`owns: ["${BETA}", "tools/harness/src/kb/b.ts"]`),
    "tools/harness/src/kb/a.ts": "export {};\n",
    "tools/harness/src/kb/b.ts": "export {};\n",
    "docs/orphan.md": "# Orphan\n",
  };
  const { status, lines } = await kbCheck(tree, ["--strict"]);
  expect(status).toBe(0);
  expect(lines).toEqual([
    `warning: .:1: 1 tracked file is owned by no charter, by top-level directory: docs 1; example: docs/orphan.md; ${SUMMARY_FIX}`,
    `warning: tools/harness/src/kb:1: code domain tools/harness/src/kb has files owned by more than one charter: ${ALPHA} and ${BETA}; split the code domain, or adjust the owns: globs so one charter owns all of it`,
    "kb-check: 2 domain warnings (warn only)",
  ]);
});

it("with no charter, the unowned files are one summary line, and kb-check still exits 0 under --strict", async () => {
  const tree: Tree = {
    "docs/index.md": "",
    "docs/a.md": "# A\n",
  };
  const { status, lines } = await kbCheck(tree, ["--strict"]);
  expect(status).toBe(0);
  expect(lines).toEqual([
    `warning: .:1: 2 tracked files are owned by no charter, by top-level directory: docs 2; examples: docs/a.md, docs/index.md; ${SUMMARY_FIX}`,
    "kb-check: 1 domain warning (warn only)",
  ]);
});

it("--list-unowned adds one line per unowned file after the summary, and changes no exit status", async () => {
  const tree: Tree = {
    "docs/index.md": "",
    "docs/a.md": "# A\n",
  };
  const { status, lines } = await kbCheck(tree, ["--strict", "--list-unowned"]);
  expect(status).toBe(0);
  expect(warningsOf(lines)).toEqual([
    `warning: .:1: 2 tracked files are owned by no charter, by top-level directory: docs 2; examples: docs/a.md, docs/index.md; ${SUMMARY_FIX}`,
    "warning: docs/a.md:1: docs/a.md is owned by no charter; add a glob for it to a charter's owns:",
    "warning: docs/index.md:1: docs/index.md is owned by no charter; add a glob for it to a charter's owns:",
  ]);
});

/** The repository's tracked files and their text, read as the hook reads them, and its harness commands. */
function repositoryDeps(): TreeDeps & Pick<KbDeps, "adrPath"> {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
  const listed = spawnSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: repo, encoding: "utf8", env: cleanGitEnv() },
  );
  const files = listed.stdout.split("\0").filter(Boolean);
  return {
    files: () => files,
    // A listed directory (a nested worktree) has no text, as the hook's own reader skips it.
    read: (path) => {
      const full = resolve(repo, path);
      return statSync(full, { throwIfNoEntry: false })?.isFile()
        ? readFileSync(full, "utf8")
        : null;
    },
    commands: () => domains,
    adrPath: (number) => adrPathByNumber(nodeFileSystem, repo, number),
  };
}

it("the repository's platform charter owns the root files, and no two charters claim one tracked file", () => {
  const deps = repositoryDeps();
  const { charters } = readDomainDocuments(deps);
  expect(charters).toContainEqual(
    expect.objectContaining({
      file: CONTEXT_MAP,
      domain: "platform",
      owns: expect.arrayContaining(["AGENTS.md", "docs/decisions/**"]),
    }),
  );
  expect(
    findings(deps).filter((problem) =>
      problem.message.includes("owned by more than one charter"),
    ),
  ).toEqual([]);
});

it("the repository's own run prints one summary for its unowned files, not one line per file", async () => {
  const lines: string[] = [];
  await run(["--strict"], repositoryDeps(), (line) => lines.push(line));
  const summaries = lines.filter((line) => SUMMARY.test(line));
  expect(summaries).toHaveLength(1);
  expect(lines.filter((line) => DETAIL.test(line))).toEqual([]);
});

it("the repository's --list-unowned run prints one line per unowned file, the count the summary names", async () => {
  const lines: string[] = [];
  await run(["--list-unowned"], repositoryDeps(), (line) => lines.push(line));
  const summary = lines.find((line) => SUMMARY.test(line));
  const named = Number(SUMMARY.exec(summary ?? "")?.[1]);
  expect(named).toBeGreaterThan(0);
  expect(lines.filter((line) => DETAIL.test(line))).toHaveLength(named);
});
