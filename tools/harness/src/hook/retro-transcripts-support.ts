import { vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";

export interface Tree {
  dirs: Record<string, string[]>;
  heads?: Record<string, string>;
  files?: Record<string, string>;
}

const notFound = (path: string) =>
  Promise.reject(
    Object.assign(new Error(`ENOENT ${path}`), { code: "ENOENT" }),
  );

async function* linesOf(text: string): AsyncGenerator<string> {
  const lines = text.split("\n");
  if (lines.at(-1) === "") {
    lines.pop();
  }
  yield* lines;
}

export function fakeFs(tree: Tree) {
  return {
    readdir: vi.fn<FileSystem["readdir"]>((path) =>
      tree.dirs[path] ? Promise.resolve(tree.dirs[path]) : notFound(path),
    ),
    isDirectory: vi.fn<FileSystem["isDirectory"]>((path) =>
      Promise.resolve(path in tree.dirs),
    ),
    readHead: vi.fn<FileSystem["readHead"]>((path) =>
      tree.heads?.[path] !== undefined
        ? Promise.resolve(tree.heads[path])
        : notFound(path),
    ),
    readFile: vi.fn<FileSystem["readFile"]>((path) =>
      tree.files?.[path] !== undefined
        ? Promise.resolve(tree.files[path])
        : notFound(path),
    ),
    readLines: vi.fn<FileSystem["readLines"]>((path) => {
      if (tree.files?.[path] === undefined) {
        throw Object.assign(new Error(`ENOENT ${path}`), { code: "ENOENT" });
      }
      return linesOf(tree.files[path]);
    }),
  };
}

export function port(fake: ReturnType<typeof fakeFs>): FileSystem {
  const used: Pick<
    FileSystem,
    "readdir" | "isDirectory" | "readHead" | "readFile" | "readLines"
  > = fake;
  return used as FileSystem;
}
