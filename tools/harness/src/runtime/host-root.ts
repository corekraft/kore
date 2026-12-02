import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

export function hostLocksDirectory(
  env: Readonly<Record<string, string | undefined>>,
): string {
  const names = ["KORE_HOST_ROOT", "HOME"] as const;
  const name = names.find((n) => env[n] !== undefined && env[n] !== "");
  const root = name === undefined ? homedir() : env[name]!;
  if (!isAbsolute(root)) {
    throw new Error(
      `${name ?? "the home directory"} must be an absolute path, got "${root}"; set KORE_HOST_ROOT to an absolute directory or unset it`,
    );
  }
  return join(root, ".kore", "locks");
}
