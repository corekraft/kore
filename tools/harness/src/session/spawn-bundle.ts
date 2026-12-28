import { harnessFreshness, type Freshness } from "../judge/index.js";
import {
  DEFAULT_REPOSITORY,
  withoutGitEnv,
  type CliDeps,
} from "../runtime/index.js";
import { FAILED } from "./output.js";
import { mergeBaseGate, mergeBaseOn } from "./spawn-bundle-merge-base.js";

type BundleStampOf = () => string | undefined;

export interface BundleRefusal {
  error: string;
  code: number;
}

type Deps = Pick<
  CliDeps,
  "runner" | "root" | "stderr" | "env" | "fs" | "bundleUrl"
>;

const FIX = "Update this worktree, then run `mise run harness-build`.";

const NO_CHECKOUT = `Could not find this worktree's checkout, so the harness bundle cannot be compared with its sources. ${FIX}`;

const NO_STAMP = `The harness bundle has no commit stamp, so it cannot be compared with this worktree's sources. ${FIX}`;

function warn(deps: Pick<CliDeps, "stderr">, message: string): void {
  deps.stderr(`warning: ${message}\n`);
}

function refusal(error: string): BundleRefusal {
  return { error, code: FAILED };
}

async function sourcesFreshness(
  deps: Pick<Deps, "runner" | "env">,
  root: string,
  stamp: string,
): Promise<Freshness> {
  const done = await deps.runner.run(
    "git",
    ["diff", "--name-only", stamp, "HEAD", "--", "tools/harness"],
    { cwd: root, env: withoutGitEnv(deps.env) },
  );
  if (done.code !== 0) {
    return {
      state: "unknown",
      message: `Could not compare the harness bundle (${stamp}) with this worktree's sources: ${done.stderr.trim()}. ${FIX}`,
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
  role: string,
): Promise<BundleRefusal | undefined> {
  const flag = await mergeBaseOn(deps);
  if (typeof flag !== "boolean") {
    warn(deps, flag.warning);
  }
  const merged = flag === true;
  const root = await deps.root().catch(() => undefined);
  if (merged && root !== undefined) {
    return mergeBaseGate(deps, root, stampOf, role);
  }
  if (root === undefined) {
    return refusal(NO_CHECKOUT);
  }
  const stamp = stampOf();
  if (stamp === undefined) {
    return refusal(NO_STAMP);
  }
  const local = await sourcesFreshness(deps, root, stamp);
  if (local.state !== "current") {
    return refusal(local.message);
  }
  const origin = await originFreshness(deps.runner, root, stamp);
  if (origin.state !== "current") {
    warn(deps, origin.message);
  }
  return undefined;
}
