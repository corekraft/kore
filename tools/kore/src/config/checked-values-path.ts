import { realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";

export function checkedValuesPath(
  root: string,
  path: string,
): string | { reason: string } {
  if (isAbsolute(path)) {
    return {
      reason: `path is absolute: ${path}; use a path relative to the repository root, or remove the entry`,
    };
  }
  if (path === "") {
    return {
      reason:
        "path is empty; write a path to a file inside the repository, or remove the entry",
    };
  }
  const resolved = resolve(root, path);
  const inner = relative(root, resolved);
  if (inner === "") {
    return {
      reason: `path is the repository root itself: ${path}; write a path to a file inside the repository, or remove the entry`,
    };
  }
  if (inner === ".." || inner.startsWith("../")) {
    return {
      reason: `path leaves the repository root: ${path}; use a path inside the repository, or remove the entry`,
    };
  }
  let realTarget: string;
  try {
    realTarget = realpathSync(resolved);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return resolved;
    }
    return {
      reason: `path cannot be read (${code}): ${path}; repair the link or the permission, or remove the entry`,
    };
  }
  const realRoot = realpathSync(root);
  const realInner = relative(realRoot, realTarget);
  if (
    realInner === ".." ||
    realInner.startsWith("../") ||
    isAbsolute(realInner)
  ) {
    return {
      reason: `path leads out of the repository through a link: ${path}; use a path inside the repository, or remove the link`,
    };
  }
  if (!statSync(realTarget).isFile()) {
    return {
      reason: `path is not a file: ${path}; use a path to a file, or remove the entry`,
    };
  }
  return resolved;
}
