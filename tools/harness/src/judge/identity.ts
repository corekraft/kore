import type { Runner } from "../runtime/index.js";
import type { Pattern } from "./declaration.js";
import type { ChangedFile } from "./diff.js";

export type ProvenPaths = ReadonlySet<string>;

export const NONE_PROVEN: ProvenPaths = new Set();

function failedPaths(stdout: string): Set<string> | undefined {
  try {
    const result = JSON.parse(stdout) as { failures?: unknown };
    if (!Array.isArray(result.failures)) {
      return undefined;
    }
    return new Set(
      result.failures.flatMap((failure: { path?: unknown }) =>
        typeof failure.path === "string" ? [failure.path] : [],
      ),
    );
  } catch {
    return undefined;
  }
}

export async function readIdentity(
  runner: Runner,
  root: string,
  range: { base: string; head: string; pattern: Pattern },
  files: readonly ChangedFile[],
): Promise<ProvenPaths> {
  if (range.pattern !== "no-behaviour-change") {
    return NONE_PROVEN;
  }
  const done = await runner.run(
    "mise",
    ["run", "identity-check", range.base, range.head],
    { cwd: root },
  );
  const failed = failedPaths(done.stdout);
  if (failed === undefined) {
    return NONE_PROVEN;
  }
  return new Set(
    files
      .filter((f) => !f.deleted && f.path === f.previousPath)
      .map((f) => f.path)
      .filter((path) => !failed.has(path)),
  );
}
