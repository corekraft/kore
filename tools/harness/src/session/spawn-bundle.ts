import { harnessFreshness, type Freshness } from "../judge/index.js";
import { DEFAULT_REPOSITORY, type CliDeps } from "../runtime/index.js";
import { FAILED } from "./output.js";

type BundleStampOf = () => string | undefined;

export interface BundleRefusal {
  error: string;
  code: number;
}

type Deps = Pick<CliDeps, "runner" | "root" | "stderr">;

const NO_CHECKOUT =
  "Could not find this worktree's checkout, so the harness bundle cannot be compared with its sources. Continuing without the bundle check.";

const NO_STAMP =
  "The harness bundle has no commit stamp, so it cannot be compared with this worktree's sources. Rebuild it with `mise run harness-build`. Continuing without the bundle check.";

function warn(deps: Pick<CliDeps, "stderr">, message: string): void {
  deps.stderr(`warning: ${message}\n`);
}

async function sourcesFreshness(
  runner: CliDeps["runner"],
  root: string,
  stamp: string | undefined,
): Promise<Freshness> {
  if (stamp === undefined) {
    return { state: "unknown", message: NO_STAMP };
  }
  const done = await runner.run(
    "git",
    ["diff", "--name-only", stamp, "HEAD", "--", "tools/harness"],
    { cwd: root },
  );
  if (done.code !== 0) {
    return {
      state: "unknown",
      message: `Could not compare the harness bundle (${stamp}) with this worktree's sources: ${done.stderr.trim()}. Continuing without the bundle check.`,
    };
  }
  const changed = done.stdout
    .split("\n")
    .filter((line) => line.trim() !== "").length;
  if (changed === 0) {
    return { state: "current" };
  }
  const files = changed === 1 ? "file" : "files";
  return {
    state: "behind",
    message: `The harness bundle (built at ${stamp}) is older than the sources under tools/harness in this worktree: ${changed} ${files} changed since. Update this worktree, run \`mise run harness-build\`, then rerun session spawn.`,
  };
}

async function originFreshness(
  runner: CliDeps["runner"],
  root: string,
  stamp: string,
): Promise<Freshness> {
  const api = async (args: readonly string[]): Promise<string> => {
    const done = await runner.run("gh", args, { cwd: root });
    if (done.code !== 0) {
      throw new Error(done.stderr.trim());
    }
    return done.stdout;
  };
  return harnessFreshness(api, DEFAULT_REPOSITORY, stamp);
}

export async function bundleGate(
  deps: Deps,
  stampOf: BundleStampOf,
): Promise<BundleRefusal | undefined> {
  const root = await deps.root().catch(() => undefined);
  if (root === undefined) {
    warn(deps, NO_CHECKOUT);
    return undefined;
  }
  const stamp = stampOf();
  const local = await sourcesFreshness(deps.runner, root, stamp);
  if (local.state === "behind") {
    return { error: local.message, code: FAILED };
  }
  if (local.state === "unknown") {
    warn(deps, local.message);
  }
  if (stamp === undefined) {
    return undefined;
  }
  const origin = await originFreshness(deps.runner, root, stamp);
  if (origin.state !== "current") {
    warn(deps, origin.message);
  }
  return undefined;
}
