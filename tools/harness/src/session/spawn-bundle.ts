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

type Deps = Pick<CliDeps, "runner" | "root" | "stderr" | "env">;

interface Against {
  readonly ref: string;
  readonly at: string;
}

const REVIEWER = "principles-review";

const HEAD: Against = { ref: "HEAD", at: "this worktree" };

function leadLine(path: string): string {
  return `The lead of the product runs \`harness bundle build --worktree ${path}\` from its own terminal, then reruns session spawn. A writer reports blocked to its lead with that line.`;
}

const NO_CHECKOUT = `Could not find this worktree's checkout, so the harness bundle cannot be compared with its sources. ${leadLine("<path>")}`;

function noStamp(root: string): string {
  return `The harness bundle has no commit stamp, so it cannot be compared with this worktree's sources. ${leadLine(root)}`;
}

function warn(deps: Pick<CliDeps, "stderr">, message: string): void {
  deps.stderr(`warning: ${message}\n`);
}

function refusal(error: string): BundleRefusal {
  return { error, code: FAILED };
}

function changedCount(stdout: string): number {
  return stdout.split("\n").filter((line) => line.trim() !== "").length;
}

function files(count: number): string {
  return count === 1 ? "file" : "files";
}

function short(sha: string): string {
  return sha.slice(0, 12);
}

async function gitIn(
  deps: Pick<Deps, "runner" | "env">,
  root: string,
  args: readonly string[],
) {
  return deps.runner.run("git", args, {
    cwd: root,
    env: withoutGitEnv(deps.env),
  });
}

async function sourcesFreshness(
  deps: Pick<Deps, "runner" | "env">,
  root: string,
  stamp: string,
  against: Against,
): Promise<Freshness> {
  const done = await gitIn(deps, root, [
    "diff",
    "--name-only",
    stamp,
    against.ref,
    "--",
    "tools/harness",
  ]);
  if (done.code !== 0) {
    return {
      state: "unknown",
      message: `Could not compare the harness bundle (${stamp}) with the sources under tools/harness at ${against.at}: ${done.stderr.trim()}. ${leadLine(root)}`,
    };
  }
  const changed = changedCount(done.stdout);
  if (changed === 0) {
    return { state: "current" };
  }
  return {
    state: "behind",
    message: `The harness bundle (built at ${stamp}) is older than the sources under tools/harness at ${against.at}: ${changed} ${files(changed)} changed since. ${leadLine(root)}`,
  };
}

async function mergeBaseOf(
  deps: Pick<Deps, "runner" | "env">,
  root: string,
): Promise<string | BundleRefusal> {
  const done = await gitIn(deps, root, ["merge-base", "HEAD", "origin/main"]);
  if (done.code !== 0) {
    return refusal(
      `Could not find the merge base of this head and origin/main: ${done.stderr.trim()}. Fetch origin/main in this worktree, then rerun session spawn.`,
    );
  }
  return done.stdout.trim();
}

async function claudeHeld(
  deps: Pick<Deps, "runner" | "env">,
  root: string,
  base: string,
): Promise<BundleRefusal | undefined> {
  const done = await gitIn(deps, root, [
    "diff",
    "--name-only",
    base,
    "HEAD",
    "--",
    ".claude",
  ]);
  if (done.code !== 0) {
    return refusal(
      `Could not compare .claude with the merge base ${short(base)}: ${done.stderr.trim()}. Fetch origin/main in this worktree, then rerun session spawn.`,
    );
  }
  const changed = changedCount(done.stdout);
  if (changed === 0) {
    return undefined;
  }
  return refusal(
    `The head changes ${changed} ${files(changed)} under .claude since its merge base ${short(base)}. The Reviewer reads its own definition from .claude, so hold this head. Report blocked to your lead.`,
  );
}

async function againstOf(
  deps: Pick<Deps, "runner" | "env">,
  root: string,
  role: string,
): Promise<Against | BundleRefusal> {
  if (role !== REVIEWER) {
    return HEAD;
  }
  const base = await mergeBaseOf(deps, root);
  if (typeof base !== "string") {
    return base;
  }
  const held = await claudeHeld(deps, root, base);
  if (held !== undefined) {
    return held;
  }
  return { ref: base, at: `the merge base ${short(base)}` };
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
  const root = await deps.root().catch(() => undefined);
  if (root === undefined) {
    return refusal(NO_CHECKOUT);
  }
  const stamp = stampOf();
  if (stamp === undefined) {
    return refusal(noStamp(root));
  }
  const against = await againstOf(deps, root, role);
  if ("error" in against) {
    return against;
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
