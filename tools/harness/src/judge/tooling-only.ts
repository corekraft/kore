import type { ChangedFile } from "./diff.js";
import type { Declaration } from "./declaration.js";
import type { Hints } from "./hints.js";

const TOOLING_ROOT = "tools/harness/";

const isTooling = (path: string): boolean => path.startsWith(TOOLING_ROOT);

const onlyTooling = (files: readonly ChangedFile[]): boolean =>
  files.length > 0 &&
  files.every(
    (file) =>
      isTooling(file.path) &&
      (file.previousPath === "" || isTooling(file.previousPath)),
  );

export function withToolingOnly(
  hints: Hints,
  declaration: Declaration,
  files: readonly ChangedFile[],
): Hints {
  const reasoned =
    declaration.ok &&
    declaration.pattern === "none" &&
    declaration.reason !== undefined;
  return reasoned && onlyTooling(files)
    ? { ...hints, toolingOnly: true }
    : hints;
}
