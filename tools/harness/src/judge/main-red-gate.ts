import { modeOf, readInventory, type Mode } from "../guardrail/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";
import { fullRunPassed, readMainRed, ReadError } from "./main-red-read.js";
import {
  MAIN_RED_FLAG,
  MAIN_RED_RULE,
  refusalOf,
  repairsOf,
  type RedRun,
} from "./main-red.js";

export interface GateInput {
  fs: FileSystem;
  runner: Runner;
  root: string;
  repo: string;
  pr: number;
  head: string;
  rerun: string;
}

export interface GateOutcome {
  mode: Mode;
  refusal: string | undefined;
}

function unreadable(error: string, pr: number, rerun: string): string {
  return `main's red state cannot be read: ${error.replace(/\.$/, "")}. PR #${pr} was not merged. Fix the read, then rerun \`${rerun}\`.`;
}

async function bodyOf({ runner, root, repo, pr }: GateInput): Promise<string> {
  const done = await runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", repo, "--json", "body"],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new ReadError(
      `gh could not read the body of PR #${pr}: ${done.stderr.trim()}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(done.stdout);
  } catch {
    throw new ReadError(
      `gh could not read the body of PR #${pr}: it printed no JSON.`,
    );
  }
  return typeof parsed === "object" &&
    parsed !== null &&
    "body" in parsed &&
    typeof parsed.body === "string"
    ? parsed.body
    : "";
}

async function isRepair(input: GateInput, red: readonly RedRun[]) {
  if (red.some((entry) => entry.reason === "running")) {
    return false;
  }
  const named = repairsOf(await bodyOf(input));
  const covered = red.every((entry) => named.includes(entry.run.id));
  return (
    covered &&
    (await fullRunPassed(input.runner, input.root, input.repo, input.head))
  );
}

async function modeOfRule(fs: FileSystem, root: string): Promise<Mode> {
  return modeOf(
    await readInventory((path) => fs.readFile(path), root),
    MAIN_RED_RULE,
  );
}

export async function mainRedGate(
  input: GateInput,
): Promise<GateOutcome | undefined> {
  const { fs, root, repo, pr } = input;
  if (!(await localFlagOn(fs, root, MAIN_RED_FLAG))) {
    return undefined;
  }
  const mode = await modeOfRule(fs, root);
  try {
    const read = await readMainRed(input.runner, root, repo);
    if (!read.ok) {
      return { mode, refusal: unreadable(read.error, pr, input.rerun) };
    }
    if (read.red.length === 0 || (await isRepair(input, read.red))) {
      return { mode, refusal: undefined };
    }
    return { mode, refusal: refusalOf(read.red, pr, repo, input.rerun) };
  } catch (error) {
    if (error instanceof ReadError) {
      return { mode, refusal: unreadable(error.message, pr, input.rerun) };
    }
    throw error;
  }
}
