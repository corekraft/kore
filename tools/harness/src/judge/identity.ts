import type { Runner } from "../runtime/index.js";
import type { Pattern } from "./declaration.js";
import type { ChangedFile } from "./diff.js";

export type ProvenPaths = ReadonlySet<string>;

export const NONE_PROVEN: ProvenPaths = new Set();

function identicalPaths(stdout: string): Set<string> {
  try {
    const result: unknown = JSON.parse(stdout);
    const files = (result as { files?: unknown }).files;
    if (!Array.isArray(files)) {
      return new Set();
    }
    return new Set(
      files.flatMap((entry: { path?: unknown; result?: unknown }) =>
        entry.result === "identical" && typeof entry.path === "string"
          ? [entry.path]
          : [],
      ),
    );
  } catch {
    return new Set();
  }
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
  const identical = identicalPaths(done.stdout);
  return new Set(candidates.filter((path) => identical.has(path)));
}
