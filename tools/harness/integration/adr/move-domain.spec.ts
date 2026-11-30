// harness adr move over a real temporary repository: one domain's ADRs moved end to end with git, every link rewritten, then kb-check clean; a second run changes nothing (#2315).
// ADR: 0193

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { findings } from "../../src/kb/index.js";
import {
  ProcessRunner,
  nodeFileSystem,
  type CliDeps,
  type RunOptions,
} from "../../src/runtime/index.js";
import { cleanGitEnv } from "../../src/testing/index.js";

const ROWS = (...lines: string[]): string => lines.join("\n");

/** An ADR with the front matter kb-check asks of one. */
const adr = (number: string, title: string, body: string, extra = "") =>
  ROWS(
    "---",
    `status: ${extra === "" ? "accepted" : "superseded"}`,
    "scope: platform",
    ...(extra === "" ? [] : [extra]),
    `summary: ${title}.`,
    "date: 2026-01-01",
    "last-verified: 2026-01-01",
    "---",
    "",
    `# ADR ${number}: ${title}`,
    "",
    "Source: [plan 1](../../infra/plans/1-plan.md#step-1-move)",
    "",
    "## Decision",
    "",
    body,
    "",
  );

const CLASSIFICATION = ROWS(
  "{",
  '  "0001": { "home": "platform", "why": "every domain" },',
  '  "0002": { "home": "cli", "why": "the CLI" },',
  '  "0003": { "home": "cli", "why": "the CLI again" }',
  "}",
  "",
);

const TREE: Record<string, string> = {
  "AGENTS.md": ROWS(
    "# Agents",
    "",
    "Read [the CLI decision][cli].",
    "",
    "[cli]: docs/decisions/0002-second.md#decision",
    "",
  ),
  "infra/plans/1-plan.md": ROWS(
    "---",
    "status: active",
    "summary: The plan.",
    "last-verified: 2026-01-01",
    "---",
    "",
    "# Plan 1",
    "",
    "## Step 1: Move",
    "",
    "See [ADR 3](../../docs/decisions/0003-third.md).",
    "",
  ),
  "docs/index.md": ROWS(
    "# Index",
    "",
    "## Plans",
    "",
    "- [`infra/plans/1-plan.md`](../infra/plans/1-plan.md) — the plan.",
    "",
    "## Decisions",
    "",
    "- [`docs/decisions/0001-first.md`](decisions/0001-first.md) — first.",
    "- [`docs/decisions/0002-second.md`](decisions/0002-second.md) — second.",
    "- [`docs/decisions/0003-third.md`](decisions/0003-third.md) — third.",
    "",
  ),
  "docs/decisions/classification.yaml": CLASSIFICATION,
  "docs/decisions/0001-first.md": adr(
    "0001",
    "First",
    "Replaced by [ADR 2](0002-second.md#decision).",
    "superseded-by: docs/decisions/0002-second.md",
  ),
  "docs/decisions/0002-second.md": adr(
    "0002",
    "Second",
    ROWS(
      "It replaces [ADR 1](0001-first.md) and leads to [ADR 3][three].",
      "Listed in [the index](../index.md).",
      "",
      "[three]: ./0003-third.md#decision",
    ),
  ),
  "docs/decisions/0003-third.md": adr(
    "0003",
    "Third",
    "It follows [ADR 2](0002-second.md#decision).",
  ),
  "docs/domains/cli/CHARTER.md": ROWS(
    "---",
    "status: active",
    "summary: The CLI domain.",
    "last-verified: 2026-01-01",
    'owns: ["docs/domains/cli/**"]',
    "---",
    "",
    "# CLI charter",
    "",
  ),
};

const directories: string[] = [];

afterEach(async () => {
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

function git(cwd: string, args: readonly string[]): string {
  return execFileSync(
    "git",
    ["-c", "user.name=move", "-c", "user.email=move@example.invalid", ...args],
    { cwd, encoding: "utf8", env: cleanGitEnv() },
  );
}

/** A repository on branch main holding the tree, committed, with one file changed from it when `change` is given. */
async function repository(change: Record<string, string> = {}) {
  const root = await mkdtemp(join(tmpdir(), "adr-move-"));
  directories.push(root);
  git(root, ["init", "-q", "-b", "main"]);
  for (const [path, text] of Object.entries({ ...TREE, ...change })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "tree"]);
  return root;
}

/** Real adapters at the repository root: git and mkdir run for real, without the parent's git variables. */
function realDeps(root: string) {
  const out: string[] = [];
  const err: string[] = [];
  const processes = new ProcessRunner();
  const deps: CliDeps = {
    runner: {
      run: (command, args, options: RunOptions = {}) =>
        processes.run(command, args, { ...options, env: cleanGitEnv() }),
    },
    clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
    fs: nodeFileSystem,
    root: () => Promise.resolve(root),
    ids: { next: () => "id" },
    env: {},
    cwd: root,
    stdin: () => Promise.resolve(""),
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
  };
  return { deps, out, err };
}

/** kb-check's findings over the repository's tracked files, as the hook reads them. */
function kbFindings(root: string) {
  const tracked = git(root, ["ls-files"]).split("\n").filter(Boolean);
  return findings({
    files: () => tracked,
    read: (path) => readFileSync(join(root, path), "utf8"),
  });
}

const read = (root: string, path: string): string =>
  readFileSync(join(root, path), "utf8");

const MOVE = ["adr", "move", "cli", "--main", "main"];

describe("harness adr move over a real repository", () => {
  it("starts from a tree kb-check passes, so a clean result after the move is not vacuous", async () => {
    expect(kbFindings(await repository())).toEqual([]);
  });

  it("moves the domain's ADRs with git, rewrites every link to them, and leaves kb-check clean", async () => {
    const root = await repository();
    const { deps, err } = realDeps(root);
    expect(await run(MOVE, deps)).toBe(0);
    expect(err).toEqual([]);
    expect(git(root, ["ls-files", "docs"]).split("\n")).toEqual([
      "docs/decisions/0001-first.md",
      "docs/decisions/classification.yaml",
      "docs/decisions/moved.md",
      "docs/domains/cli/CHARTER.md",
      "docs/domains/cli/decisions/0002-second.md",
      "docs/domains/cli/decisions/0003-third.md",
      "docs/index.md",
      "",
    ]);
    expect(git(root, ["diff", "--name-only"])).toBe("");
    expect(kbFindings(root)).toEqual([]);
  });

  it("rewrites links from each linking file's own folder, inline and by reference, inside the moved ADRs too", async () => {
    const root = await repository();
    await run(MOVE, realDeps(root).deps);
    expect(read(root, "AGENTS.md")).toContain(
      "[cli]: docs/domains/cli/decisions/0002-second.md#decision",
    );
    expect(read(root, "docs/decisions/0001-first.md")).toContain(
      "superseded-by: docs/domains/cli/decisions/0002-second.md",
    );
    expect(read(root, "docs/index.md")).toContain(
      "- [`docs/domains/cli/decisions/0003-third.md`](domains/cli/decisions/0003-third.md) — third.",
    );
    const second = read(root, "docs/domains/cli/decisions/0002-second.md");
    expect(second).toContain(
      "Source: [plan 1](../../../../infra/plans/1-plan.md#step-1-move)",
    );
    expect(second).toContain(
      "It replaces [ADR 1](../../../decisions/0001-first.md) and leads to [ADR 3][three].",
    );
    expect(second).toContain("[three]: 0003-third.md#decision");
    expect(read(root, "docs/decisions/moved.md")).toContain(
      "- ADR 0003 (cli): [`docs/domains/cli/decisions/0003-third.md`](../domains/cli/decisions/0003-third.md)",
    );
  });

  it("changes nothing on a second run", async () => {
    const root = await repository();
    await run(MOVE, realDeps(root).deps);
    const status = git(root, ["status", "--porcelain"]);
    const index = read(root, "docs/index.md");
    const again = realDeps(root);
    expect(await run(MOVE, again.deps)).toBe(0);
    expect(again.out).toEqual([
      "Nothing to change: every cli ADR is in docs/domains/cli/decisions and every link is current.\n",
    ]);
    expect(git(root, ["status", "--porcelain"])).toBe(status);
    expect(read(root, "docs/index.md")).toBe(index);
  });
});

describe("harness adr move refusals over a real repository", () => {
  it("refuses an ADR missing from the classification list and moves nothing", async () => {
    const root = await repository({
      "docs/decisions/classification.yaml": CLASSIFICATION.replace(
        ',\n  "0003": { "home": "cli", "why": "the CLI again" }',
        "",
      ),
    });
    const { deps, err } = realDeps(root);
    expect(await run(MOVE, deps)).toBe(1);
    expect(err).toEqual([
      "ADR 0003 has no entry in docs/decisions/classification.yaml; add each number with its home domain or platform (write-adr skill), then rerun. Nothing was moved.\n",
    ]);
    expect(git(root, ["status", "--porcelain"])).toBe("");
  });

  it("refuses a domain whose charter is not on main, even when it is in the worktree", async () => {
    const root = await repository();
    git(root, ["rm", "-q", "--cached", "docs/domains/cli/CHARTER.md"]);
    git(root, ["commit", "-q", "-m", "no charter on main"]);
    const { deps, err } = realDeps(root);
    expect(await run(MOVE, deps)).toBe(1);
    expect(err).toEqual([
      "docs/domains/cli/CHARTER.md is not on main; merge the domain's charter first (ADR 0193), or run git fetch origin main if it has merged, then rerun. Nothing was moved.\n",
    ]);
    expect(read(root, "docs/index.md")).toBe(TREE["docs/index.md"]);
  });
});
