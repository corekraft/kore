import { readdir, readFile } from "node:fs/promises";
import type { Dirent } from "node:fs";
import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export type Run = Runner["run"];

export const managedCheckNames = [
  "tool:node",
  "tool:npm",
  "tool:kubectl",
  "tool:helm",
  "tool:sops",
  "tool:docker",
  "tool:cosign",
  "container-runtime",
  "host:cpu",
  "host:memory",
  "host:disk",
  "credentials",
];

export function errno(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

export function fakeRunner(
  reply: (command: string, args: readonly string[]) => string = () => "",
) {
  const run = vi.fn<Run>(async (command, args) => ({
    stdout: reply(command, args),
    stderr: "",
    code: 0,
  }));
  return { runner: { run } as Runner, run };
}

export function fakeRepository(
  environment: Record<string, unknown> = {},
  tools: Record<string, string> = {},
  root = "/repo",
): Repository {
  return {
    root,
    versions: { tools },
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext: "k3d-kore-local",
      ...environment,
    },
  } as unknown as Repository;
}

export function fakeFileTree(files: Record<string, string>): void {
  vi.mocked(readFile).mockImplementation(async (path) => {
    const text = files[path as string];
    if (text === undefined) {
      throw errno("ENOENT");
    }
    return text;
  });
  vi.mocked(readdir).mockImplementation(
    async (path) =>
      entriesIn(files, path as string) as unknown as Awaited<
        ReturnType<typeof readdir>
      >,
  );
}

function entriesIn(files: Record<string, string>, directory: string): Dirent[] {
  const children = new Map<string, boolean>();
  for (const path of Object.keys(files)) {
    if (!path.startsWith(`${directory}/`)) {
      continue;
    }
    const [name, ...rest] = path.slice(directory.length + 1).split("/");
    children.set(
      name ?? "",
      rest.length > 0 || children.get(name ?? "") === true,
    );
  }
  if (children.size === 0) {
    throw errno("ENOENT");
  }
  return [...children].map(
    ([name, isDirectory]) =>
      ({ name, isDirectory: () => isDirectory }) as Dirent,
  );
}
