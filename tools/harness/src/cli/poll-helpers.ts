import { join } from "node:path";
import { HARNESS_CONFIG, parseHarnessConfig } from "../flow/index.js";
import {
  COMMAND_OWNED_KINDS,
  POLLER_KINDS,
  pollSignals,
  type Kind,
  type Ledger,
  type PollBudget,
} from "../ledger/index.js";
import { ownerTrustOf, type TrustRead } from "../marker-author/index.js";
import type { CommandContext } from "../runtime/index.js";

export async function markerTrustOf(
  context: CommandContext,
  on: boolean,
): Promise<TrustRead> {
  if (!on) {
    return { value: undefined };
  }
  return ownerTrustOf(context.deps.fs, await context.deps.root(), on);
}

export async function ownerLogin(
  context: CommandContext,
  repo: string,
): Promise<string | { error: string }> {
  const root = await context.deps.root().catch(() => undefined);
  const file = root === undefined ? undefined : join(root, HARNESS_CONFIG);
  if (file !== undefined && (await context.deps.fs.exists(file))) {
    const config = parseHarnessConfig(
      await context.deps.fs.readFile(file),
      HARNESS_CONFIG,
    );
    if ("error" in config) {
      return config;
    }
    if (config.ownerLogin !== undefined) {
      return config.ownerLogin;
    }
  }
  return repo.split("/")[0] ?? repo;
}

export async function pollOutcomeSignals(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  budget?: PollBudget,
) {
  const owner = await ownerLogin(context, repo);
  if (typeof owner !== "string") {
    return { ok: false as const, message: owner.error, field: "config" };
  }
  const { runner, clock, fs } = context.deps;
  const since = context.options["since"];
  const polled = await pollSignals({
    ledger,
    runner,
    clock,
    fs,
    repo,
    owner,
    ...(typeof since === "string" ? { since } : {}),
    ...(budget === undefined ? {} : { budget }),
  });
  return polled.ok ? polled : { ...polled, field: "github" };
}

export function pollerOnly(input: unknown): string | undefined {
  const { source, kind } = (input ?? {}) as Record<string, unknown>;
  if (source === "github" || POLLER_KINDS.includes(kind as Kind)) {
    return `Events from source github, and kinds ${POLLER_KINDS.join(", ")}, are not recordable by hand: only \`ledger poll-github\` writes them, from GitHub's own records.`;
  }
  if (COMMAND_OWNED_KINDS.includes(kind as Kind)) {
    return `${String(kind)} is written only by \`harness platform rollout-record\`, which checks the release locks first; it is not recordable by hand.`;
  }
  return undefined;
}

export const DEFAULT_REPO = "corekraft/kore";

export function repoOf(
  options: CommandContext["options"],
): string | { error: string } {
  const repo = options["repo"];
  if (typeof repo !== "string") {
    return DEFAULT_REPO;
  }
  return /^[\w.-]+\/[\w.-]+$/.test(repo)
    ? repo
    : {
        error: `Invalid --repo "${repo}". Use owner/name, such as ${DEFAULT_REPO}.`,
      };
}
