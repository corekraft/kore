import { posix } from "node:path";
import type { FileSystem, Runner } from "../runtime/index.js";
import { CLASSIFICATION, parseClassification } from "./classification.js";
import { AdrError, DECISIONS, DOMAINS } from "./layout.js";
import { adrFiles } from "./lookup.js";
import { planMove, type FileMove, type MarkdownFile } from "./move-plan.js";

export interface MoveDeps {
  runner: Pick<Runner, "run">;
  fs: Pick<FileSystem, "isDirectory" | "readdir" | "readFile" | "writeFile">;
}

export interface MoveOptions {
  dryRun: boolean;
  main: string;
}

export interface MoveReport {
  slug: string;
  dryRun: boolean;
  moves: FileMove[];
  writes: string[];
}

const SLUG = /^[a-z][a-z0-9-]*$/;
function recover(slug: string): string {
  return `Discard the partial move with git restore --staged --worktree -- . (every uncommitted change in this worktree) and git clean -fd -- ${DOMAINS}/${slug} ${DECISIONS}/moved.md, then rerun from fresh main.`;
}
const NOT_A_CHECKOUT =
  "Run it from a kore checkout with git on PATH, then rerun.";

function missing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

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
