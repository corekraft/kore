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
  return resolved;
}
