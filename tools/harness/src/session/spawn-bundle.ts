import { harnessFreshness, type Freshness } from "../judge/index.js";
import {
  DEFAULT_REPOSITORY,
  withoutGitEnv,
  type CliDeps,
} from "../runtime/index.js";
import { FAILED } from "./output.js";

type BundleStampOf = () => string | undefined;

export interface BundleRefusal {
  error: string;
  code: number;
}

type Deps = Pick<CliDeps, "runner" | "root" | "stderr" | "env" | "cwd">;

const REVIEWER = "principles-review";

const fix = (path: string) =>
  `Report blocked to your lead with \`harness bundle build --worktree ${path}\`. The lead runs that command from its terminal, then rerun session spawn.`;

function warn(deps: Pick<CliDeps, "stderr">, message: string): void {
  deps.stderr(`warning: ${message}\n`);
}

function refusal(error: string): BundleRefusal {
  return { error, code: FAILED };
}

function unknownMessage(stamp: string, reason: string, path: string): string {
  return `Could not compare the harness bundle (${stamp}) with this worktree's sources: ${reason}. ${fix(path)}`;
}

interface Against {
  rev: string;
  where: string;
}

async function againstOf(
  deps: Pick<Deps, "runner" | "env">,
  root: string,
  role: string | undefined,
): Promise<Against | string> {
  if (role !== REVIEWER) {
    return { rev: "HEAD", where: "in this worktree" };
  }
  const done = await deps.runner.run(
    "git",
    ["merge-base", "HEAD", "origin/main"],
    {
      cwd: root,
      env: withoutGitEnv(deps.env),
    },
  );
  if (done.code !== 0) {
    return done.stderr.trim();
  }
  return {
    rev: done.stdout.trim(),
    where: "at the merge base of this head and main",
  };
}

async function sourcesFreshness(
  deps: Pick<Deps, "runner" | "env">,
  root: string,
  stamp: string,
  against: Against,
): Promise<Freshness> {
  const done = await deps.runner.run(
    "git",
    ["diff", "--name-only", stamp, against.rev, "--", "tools/harness"],
    { cwd: root, env: withoutGitEnv(deps.env) },
  );
  if (done.code !== 0) {
    return {
      state: "unknown",
      message: unknownMessage(stamp, done.stderr.trim(), root),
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
    message: `The harness bundle (built at ${stamp}) is older than the sources under tools/harness ${against.where}: ${changed} ${files} changed since. ${fix(root)}`,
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
  role?: string,
): Promise<BundleRefusal | undefined> {
  const root = await deps.root().catch(() => undefined);
  if (root === undefined) {
    return refusal(
      `Could not find this worktree's checkout, so the harness bundle cannot be compared with its sources. ${fix(deps.cwd)}`,
    );
  }
  const stamp = stampOf();
  if (stamp === undefined) {
    return refusal(
      `The harness bundle has no commit stamp, so it cannot be compared with this worktree's sources. ${fix(root)}`,
    );
  }
  const against = await againstOf(deps, root, role);
  if (typeof against === "string") {
    return refusal(unknownMessage(stamp, against, root));
  }
  const local = await sourcesFreshness(deps, root, stamp, against);
  if (local.state !== "current") {
    return refusal(local.message);
  }
  const origin = await originFreshness(deps.runner, root, stamp);
  if (origin.state !== "current") {
    warn(deps, origin.message);
  }
  return undefined;
}
