import { readFile } from "node:fs/promises";
import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export type Run = Runner["run"];

export function errno(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

export function readsFrom(files: Record<string, string>): void {
  vi.mocked(readFile).mockImplementation(async (path) => {
    const suffix = Object.keys(files).find((name) =>
      (path as string).endsWith(name),
    );
    if (suffix === undefined) {
      throw errno("ENOENT");
    }
    return files[suffix] as string;
  });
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
  environment: Record<string, unknown> = {},
  root = "/repo",
): Repository {
  return {
    root,
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext: "k3d-kore-local",
      gateway: { namespace: "kore-system" },
      secrets: { sourceNamespace: "kore-secret-source" },
      ...environment,
    },
  } as unknown as Repository;
}
