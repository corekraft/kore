import { accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";

export type AgeBinaryMode = "run" | "skip";

const REQUIRED_BINARIES = ["age", "age-keygen"];

export function binaryOnPath(
  name: string,
  path = process.env.PATH ?? "",
): boolean {
  return path
    .split(delimiter)
    .filter((dir) => dir !== "")
    .some((dir) => {
      try {
        accessSync(join(dir, name), constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
}

export function ageBinaryMode(
  env: Record<string, string | undefined>,
  onPath: (name: string) => boolean,
): AgeBinaryMode {
  const missing = REQUIRED_BINARIES.filter((name) => !onPath(name));
  if (missing.length === 0) {
    return "run";
  }
  if (env.CI === undefined && onPath("age") === false) {
    return "skip";
  }
  throw new Error(
    `${missing.join(", ")} not found on the PATH, so the age round-trip spec cannot run. Add \`age\` to the install_args of this job in its workflow file, or put the age tool on the PATH, then run the job again.`,
  );
}
