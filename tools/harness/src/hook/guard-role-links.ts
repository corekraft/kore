import { lstatSync, type Stats } from "node:fs";

function statOf(path: string): Stats | null {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export const isSymlink = (path: string): boolean =>
  statOf(path)?.isSymbolicLink() ?? false;

export function isLinkOrFolder(path: string): boolean {
  const stat = statOf(path);
  return stat !== null && (stat.isSymbolicLink() || stat.isDirectory());
}

export const isRegularFile = (path: string): boolean =>
  statOf(path)?.isFile() ?? false;
