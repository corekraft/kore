import { IdeaError } from "../idea/index.js";

const RUN_NAME = /^[a-z0-9-]{1,64}$/;

export function parseRun(
  kind: string,
  source: string,
  flag: string | undefined,
  run: string | undefined,
): { run?: string } {
  if (run === undefined) {
    return {};
  }
  if (
    kind !== "verification" ||
    source !== "live-run" ||
    (flag ?? "").trim() === ""
  ) {
    throw new IdeaError(
      "--run names the shared run of a flag live run, so it needs --kind verification, --source live-run, --flag and --environment. Drop --run for any other outcome.",
    );
  }
  const name = run.trim();
  if (!RUN_NAME.test(name)) {
    throw new IdeaError(
      `--run "${name}" must be 1 to 64 lowercase letters, digits and hyphens; name the shared run, such as run-2026-12-10.`,
    );
  }
  return { run: name };
}
