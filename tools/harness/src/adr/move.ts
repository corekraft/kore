// A domain move run against the repository: refuses unless the domain's charter is on main, reads the tree, then runs the plan's git moves and writes, through the injected runner and file system (#2315).
// ADR: 0193

import { posix } from "node:path";
import type { FileSystem, Runner } from "../runtime/index.js";
import { CLASSIFICATION, parseClassification } from "./classification.js";
import { AdrError, DECISIONS, DOMAINS } from "./layout.js";
import { adrFiles } from "./lookup.js";
import { planMove, type FileMove, type MarkdownFile } from "./move-plan.js";

/** What a move touches: git and directories through the runner, file text through the file system. */
export interface MoveDeps {
  runner: Pick<Runner, "run">;
  fs: Pick<FileSystem, "isDirectory" | "readdir" | "readFile" | "writeFile">;
}

/** How to run a move: report only, and the ref the domain's charter must be on. */
export interface MoveOptions {
  dryRun: boolean;
  main: string;
}

/** What a move did, or with dryRun would do: its git moves and the paths it wrote. */
export interface MoveReport {
  slug: string;
  dryRun: boolean;
  moves: FileMove[];
  writes: string[];
}

const SLUG = /^[a-z][a-z0-9-]*$/;
/**
 * The recovery for a partial move: discard what it did, then run it again from
 * fresh main. The plan writes tracked files outside docs too (a chart reference,
 * an infra plan), so the restore names the whole worktree, and the clean names
 * the domain's folder and moved.md, the two paths a move can create untracked. A
 * rerun over the partial tree does not finish it.
 */
function recover(slug: string): string {
  return `Discard the partial move with git restore --staged --worktree -- . (every uncommitted change in this worktree) and git clean -fd -- ${DOMAINS}/${slug} ${DECISIONS}/moved.md, then rerun from fresh main.`;
}
const NOT_A_CHECKOUT =
  "Run it from a kore checkout with git on PATH, then rerun.";

function missing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Runs one command at the root; a non-zero exit is an AdrError naming the command, its message and the fix. */
async function run(
  deps: MoveDeps,
  root: string,
  command: string,
  args: readonly string[],
  fix: string,
): Promise<string> {
  const result = await deps.runner.run(command, args, { cwd: root });
  if (result.code !== 0) {
    throw new AdrError(
      `${command} ${args.join(" ")} exited ${result.code}: ${result.stderr.trim()}. ${fix}`,
    );
  }
  return result.stdout;
}

/** Writes one planned file; a write that fails names the file, the cause and the recovery, since the moves before it are already done. */
async function writePlanned(
  deps: MoveDeps,
  root: string,
  write: MarkdownFile,
  fix: string,
): Promise<void> {
  try {
    await deps.fs.writeFile(`${root}/${write.path}`, write.text);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new AdrError(`${write.path} could not be written: ${cause}. ${fix}`);
  }
}

/** Refuses unless the domain's charter is in the main ref, so no ADR lands in a folder without one. */
async function requireCharter(
  deps: MoveDeps,
  root: string,
  slug: string,
  main: string,
): Promise<void> {
  const charter = `${DOMAINS}/${slug}/CHARTER.md`;
  const result = await deps.runner.run(
    "git",
    ["cat-file", "-e", `${main}:${charter}`],
    { cwd: root },
  );
  if (result.code !== 0) {
    throw new AdrError(
      `${charter} is not on ${main}; merge the domain's charter first (ADR 0193), or run git fetch origin main if it has merged, then rerun. Nothing was moved.`,
    );
  }
}

async function readList(deps: MoveDeps, root: string) {
  let text: string;
  try {
    text = await deps.fs.readFile(`${root}/${CLASSIFICATION}`);
  } catch (error) {
    if (!missing(error)) {
      throw error;
    }
    throw new AdrError(
      `${CLASSIFICATION} is missing; restore it from main, then rerun. Nothing was moved.`,
    );
  }
  return parseClassification(text);
}

/** Every tracked Markdown file with its text; a tracked file deleted from the worktree is skipped. */
async function readMarkdown(
  deps: MoveDeps,
  root: string,
): Promise<MarkdownFile[]> {
  const listed = await run(
    deps,
    root,
    "git",
    ["ls-files", "-z", "--", "*.md"],
    NOT_A_CHECKOUT,
  );
  const files: MarkdownFile[] = [];
  for (const path of listed.split("\0").filter((name) => name !== "")) {
    try {
      files.push({ path, text: await deps.fs.readFile(`${root}/${path}`) });
    } catch (error) {
      if (!missing(error)) {
        throw error;
      }
    }
  }
  return files;
}

/**
 * Moves one domain's ADRs into `docs/domains/<slug>/decisions`. Refuses, with
 * nothing moved, when the slug is not one, the domain's charter is not on the
 * main ref, or the plan refuses (an unclassified ADR, platform). Otherwise runs
 * a `git mv` for each planned move, then writes and stages each planned file; with dryRun it
 * only reports them. A second run on a moved tree changes nothing.
 *
 * A partial failure (a mkdir, git mv, write or git add that fails) leaves the
 * moves and writes made so far in place, and the error names the RECOVER
 * commands: discard them with git restore and git clean on the domain's folder,
 * then rerun from fresh main. A rerun over the partial tree does not finish the
 * rebase of links, so the resume is the discard and the rerun, never in place.
 */
export async function moveDomain(
  deps: MoveDeps,
  root: string,
  slug: string,
  options: MoveOptions,
): Promise<MoveReport> {
  if (!SLUG.test(slug)) {
    throw new AdrError(
      `"${slug}" is not a domain slug; pass one from ${DOMAINS}/context-map.md, such as cli.`,
    );
  }
  await requireCharter(deps, root, slug, options.main);
  const list = await readList(deps, root);
  const adrs = await adrFiles(deps.fs, root);
  const markdown = await readMarkdown(deps, root);
  const plan = planMove({ slug, list, adrs, markdown });
  if (!options.dryRun) {
    const fix = recover(slug);
    for (const move of plan.moves) {
      const folder = `${root}/${posix.dirname(move.to)}`;
      await run(deps, root, "mkdir", ["-p", folder], fix);
      await run(deps, root, "git", ["mv", "--", move.from, move.to], fix);
    }
    for (const write of plan.writes) {
      await writePlanned(deps, root, write, fix);
    }
    if (plan.writes.length > 0) {
      const paths = plan.writes.map((write) => write.path);
      await run(deps, root, "git", ["add", "--", ...paths], fix);
    }
  }
  return {
    slug,
    dryRun: options.dryRun,
    moves: plan.moves,
    writes: plan.writes.map((write) => write.path),
  };
}
