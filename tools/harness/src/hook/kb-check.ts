// Knowledge health check as a hook: `harness hook kb-check [--strict]`.
// Warn mode prints findings and exits 0; --strict exits 1 when there are any,
// or when a skill is over its budget (ADR 0080). The capability status check
// (#2282) makes each differing status a finding. Staleness, the flag audit and
// the domain warnings (unowned files, ADR 0193) are warnings only, so they never
// change the exit code.
// Docs: infra/plans/4-knowledge.md#step-3-knowledge-health-check

import { adrPathByNumber } from "../adr/index.js";
import { capabilityCheck } from "../capability/index.js";
import { FlagError, unprovenFlags, unprovenLine } from "../flag/index.js";
import { run } from "../kb/index.js";
import type { KbDeps, TreeDeps } from "../kb/index.js";
import { rankingCoverage } from "../plan/index.js";
import { skillAudit } from "../skill/index.js";
import { CommandError, type CliDeps } from "../runtime/index.js";
import type { HookResult } from "./io.js";

const ENOENT = "ENOENT";
const EISDIR = "EISDIR";

async function git(
  deps: CliDeps,
  root: string,
  args: string[],
): Promise<string> {
  const result = await deps.runner.run("git", args, { cwd: root });
  if (result.code !== 0) {
    throw new CommandError(
      `git ${args.join(" ")} failed: ${result.stderr.trim()}`,
    );
  }
  return result.stdout;
}

/** Every file's newest commit date (YYYY-MM-DD), from one pass over the history, newest commit first. */
async function commitDates(
  deps: CliDeps,
  root: string,
): Promise<Map<string, string>> {
  const out = await git(deps, root, [
    "-c",
    "core.quotePath=false",
    "log",
    "--format=%x00%cs",
    "--name-only",
  ]);
  const dates = new Map<string, string>();
  for (const commit of out.split("\0")) {
    const [date = "", ...paths] = commit.split("\n");
    for (const path of paths) {
      if (path !== "" && !dates.has(path)) {
        dates.set(path, date);
      }
    }
  }
  return dates;
}

/** The first line of a failure, as the flag audit reports a run that could not start. */
const reasonOf = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).split("\n")[0] ?? "";

/** The flag audit as warning lines: none when every flag that is on has live proof. */
async function flagAudit(deps: CliDeps, root: string): Promise<string[]> {
  try {
    const unproven = await unprovenFlags(deps.fs, deps.clock, root);
    return unproven.map(unprovenLine);
  } catch (error) {
    if (error instanceof FlagError) {
      return error.message.trim().split("\n");
    }
    return [
      `flag audit could not run (${reasonOf(error)}); run \`node skills/bin/harness.mjs flag audit\` to see the cause`,
    ];
  }
}

/**
 * The repository problems kb-check reports beyond documents: `core.bare = true`
 * in the shared git config, which a fixture's `git init` under an inherited
 * GIT_DIR writes and which breaks `git pull` in the main checkout (#368).
 * git exits 1 when the key is unset, which is clean. Any other failure (an
 * unreadable config, not a repository) is an error, never a clean check.
 */
async function repositoryProblems(
  deps: CliDeps,
  root: string,
): Promise<string[]> {
  const bare = await deps.runner.run("git", ["config", "--get", "core.bare"], {
    cwd: root,
  });
  if (bare.code === 1) {
    return [];
  }
  if (bare.code !== 0) {
    throw new CommandError(
      `git config --get core.bare failed: ${bare.stderr.trim()}`,
    );
  }
  return bare.stdout.trim() === "true"
    ? [
        "git config: core.bare is true in the shared .git/config, so git pull and git status fail in the main checkout; run `git config core.bare false`, then find the git init that ran with GIT_DIR set (tools/harness/src/testing/git-env.ts: cleanGitEnv)",
      ]
    : [];
}

/** Tracked and untracked-but-not-ignored regular files under root, with their text. */
async function readTree(
  deps: CliDeps,
  root: string,
): Promise<Map<string, string>> {
  const listed = await git(deps, root, [
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
  ]);
  const tree = new Map<string, string>();
  for (const path of listed.split("\0").filter(Boolean)) {
    try {
      tree.set(path, await deps.fs.readFile(`${root}/${path}`));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== ENOENT && code !== EISDIR) {
        throw error;
      }
    }
  }
  return tree;
}

/** Runs the knowledge health check against the repository. `listUnowned` prints each unowned file, not only the summary (ADR 0193). */
export async function kbCheck(
  strict: boolean,
  deps: CliDeps,
  { listUnowned = false }: { listUnowned?: boolean } = {},
): Promise<HookResult> {
  const root = await deps.root();
  const tree = await readTree(deps, root);
  const lines: string[] = [];
  let history: Promise<Map<string, string>> | undefined;
  const treeDeps: TreeDeps = {
    files: () => [...tree.keys()],
    read: (path) => tree.get(path) ?? null,
  };
  const kbDeps: KbDeps = {
    ...treeDeps,
    adrPath: (number) => adrPathByNumber(deps.fs, root, number),
    // One git log for the whole history: a log per linked file took minutes on this repository.
    commitDate: async (path) =>
      (await (history ??= commitDates(deps, root))).get(path) ?? null,
    audit: () => skillAudit(deps.fs, root),
    flagAudit: () => flagAudit(deps, root),
    repositoryProblems: () => repositoryProblems(deps, root),
    rankingProblems: async () => rankingCoverage(treeDeps),
    capabilityProblems: () => capabilityCheck(deps, root, treeDeps),
    commands: () => deps.commands,
  };
  const flags = [
    ...(strict ? ["--strict"] : []),
    ...(listUnowned ? ["--list-unowned"] : []),
  ];
  const code = await run(flags, kbDeps, (line) => lines.push(line));
  return { code, stdout: lines.map((line) => `${line}\n`).join("") };
}
