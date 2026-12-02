import type { Runner } from "../runtime/index.js";
import type { Pattern } from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import { IdentityUnavailableError } from "./errors.js";

export type ProvenPaths = ReadonlySet<string>;

export const NONE_PROVEN: ProvenPaths = new Set();

const FIX =
  "Run `mise run identity-check -- --json <base> <head> <path>...` yourself, fix what it reports (the task is on main, and both commits are fetched), then rerun `harness judge precheck <pr>`.";

function unreadable(detail: string): IdentityUnavailableError {
  return new IdentityUnavailableError(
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

const TEMPLATES = /^(.+?\/)templates\//u;

function confinedToOneChart(files: readonly ChangedFile[]): boolean {
  const roots = new Set(
    files
      .flatMap((f) => [f.path, f.previousPath])
      .map((path) => TEMPLATES.exec(path)?.[1]),
  );
  return roots.size === 1 && !roots.has(undefined);
}

const named = (f: ChangedFile) => `${f.previousPath} -> ${f.path}`;

export async function readIdentity(
  run: { runner: Runner; root: string; pattern: Pattern },
  range: { baseSha: string; headSha: string },
  files: readonly ChangedFile[],
  unavailable: (note: string) => void,
): Promise<ProvenPaths> {
  const split = confinedToOneChart(files);
  const candidates = split
    ? [...new Set(files.flatMap((f) => [f.path, f.previousPath]))]
    : files
        .filter((f) => !f.deleted && f.path === f.previousPath)
        .map((f) => f.path);
  if (run.pattern !== "no-behaviour-change" || candidates.length === 0) {
    return NONE_PROVEN;
  }
  const done = await run.runner.run(
    "mise",
    [
      "run",
      "identity-check",
      "--",
      "--json",
      range.baseSha,
      range.headSha,
      ...candidates,
    ],
    { cwd: run.root },
  );
  try {
    const identical = identicalPaths(done.stdout, done.stderr);
    const proven = candidates.filter((path) => identical.has(path));
    if (!split) {
      return new Set(proven);
    }
    const renames = files
      .filter(
        (f) =>
          f.path !== f.previousPath &&
          identical.has(f.path) &&
          identical.has(f.previousPath),
      )
      .map(named);
    return new Set([...proven, ...renames]);
  } catch (error) {
    if (error instanceof IdentityUnavailableError) {
      unavailable(`identity check unavailable: ${error.message}`);
      return NONE_PROVEN;
    }
    throw error;
  }
}
