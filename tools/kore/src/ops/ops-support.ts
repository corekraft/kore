import { readdir, readFile } from "node:fs/promises";
import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export type Run = Runner["run"];

export function errno(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

export function fakeRunner(
  stdout: (command: string, args: readonly string[]) => string = () => "",
) {
  const run = vi.fn<Run>(async (command, args) => ({
    stdout: stdout(command, args),
    stderr: "",
    code: 0,
  }));
  return { runner: { run } as Runner, run };
}

export function fakeRepository(
  fields: Record<string, unknown> = {},
  root = "/repo",
): Repository {
  return { root, ...fields } as unknown as Repository;
}

export function serveFiles(files: Record<string, string>): void {
  vi.mocked(readFile).mockImplementation(async (path) => {
    const key = typeof path === "string" ? path : "";
    if (!(key in files)) {
      throw errno("ENOENT");
    }
    return files[key]!;
  });
}

export function serveDirectories(directories: Record<string, string[]>): void {
  vi.mocked(readdir).mockImplementation((async (
    path: string,
    options?: { withFileTypes?: boolean },
  ) => {
    if (!(path in directories)) {
      throw errno("ENOENT");
    }
    const names = directories[path]!;
    return options?.withFileTypes ? names.map((name) => ({ name })) : names;
  }) as typeof readdir);
}
