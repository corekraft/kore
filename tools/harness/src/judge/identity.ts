import type { Runner } from "../runtime/index.js";
import type { Pattern } from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";

export type ProvenPaths = ReadonlySet<string>;

export const NONE_PROVEN: ProvenPaths = new Set();

const FIX =
  "Run `mise run identity-check -- --json <base> <head> <path>...` yourself, fix what it reports (the task is on main, and both commits are fetched), then rerun `harness judge precheck <pr>`.";

function unreadable(detail: string): JudgeError {
  return new JudgeError(
    `mise run identity-check did not print the JSON result the judge reads (${detail}). ${FIX}`,
  );
}

function parsed(stdout: string, stderr: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw unreadable(stderr.trim() || "output is not JSON");
    }
    throw error;
  }
}

function identicalPaths(stdout: string, stderr: string): Set<string> {
  const files = (parsed(stdout, stderr) as { files?: unknown } | null)?.files;
  if (!Array.isArray(files)) {
    throw unreadable("no files list in the output");
  }
  return new Set(
    files.flatMap((entry: { path?: unknown; result?: unknown }) =>
      entry.result === "identical" && typeof entry.path === "string"
        ? [entry.path]
        : [],
    ),
  );
}

export async function readIdentity(
  runner: Runner,
  root: string,
  range: { base: string; head: string; pattern: Pattern },
  files: readonly ChangedFile[],
): Promise<ProvenPaths> {
  const candidates = files
    .filter((f) => !f.deleted && f.path === f.previousPath)
    .map((f) => f.path);
  if (range.pattern !== "no-behaviour-change" || candidates.length === 0) {
    return NONE_PROVEN;
  }
  const done = await runner.run(
    "mise",
    [
      "run",
      "identity-check",
      "--",
      "--json",
      range.base,
      range.head,
      ...candidates,
    ],
    { cwd: root },
  );
  const identical = identicalPaths(done.stdout, done.stderr);
  return new Set(candidates.filter((path) => identical.has(path)));
}
