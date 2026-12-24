import { join } from "node:path";
import { FlagError } from "../flag/index.js";
import { HARNESS_CONFIG, parseHarnessConfig } from "../flow/index.js";
import {
  COMMAND_OWNED_KINDS,
  POLLER_KINDS,
  pollSignals,
  type CommentFilter,
  type Kind,
  type Ledger,
  type PollBudget,
} from "../ledger/index.js";
import {
  markerAuthorsOn,
  trustedRows,
  type AuthorTrust,
} from "../marker-author/index.js";
import { CommandError, type CommandContext } from "../runtime/index.js";

type TrustRead =
  { readonly value: AuthorTrust | undefined } | { readonly error: string };

export async function markerTrustOf(
  context: CommandContext,
  on: boolean,
): Promise<TrustRead> {
  if (!on) {
    return { value: undefined };
  }
  return trustFromConfig(context, await context.deps.root());
}

async function trustFromConfig(
  context: CommandContext,
  root: string,
): Promise<TrustRead> {
  const { fs } = context.deps;
  const file = join(root, HARNESS_CONFIG);
  if (!(await fs.exists(file))) {
    return {
      error: `The marker-known-authors flag is on, but ${HARNESS_CONFIG} is missing, so no owner login can be trusted. Set ownerLogin there, then rerun.`,
    };
  }
  const config = parseHarnessConfig(await fs.readFile(file), HARNESS_CONFIG);
  if ("error" in config) {
    return { error: config.error };
  }
  if (config.ownerLogin === undefined) {
    return {
      error: `The marker-known-authors flag is on, but ${HARNESS_CONFIG} names no ownerLogin, so no owner login can be trusted. Set ownerLogin there, then rerun.`,
    };
  }
  return { value: { owner: config.ownerLogin } };
}

export async function markerTrustFor(
  context: CommandContext,
): Promise<TrustRead> {
  const { deps } = context;
  let root: string;
  try {
    root = await deps.root();
  } catch (error) {
    if (error instanceof CommandError) {
      return {
        error: `The repo root cannot be found (${error.message}), so the marker-known-authors flag cannot be read. Run the harness from inside the repository, or set CLAUDE_PROJECT_DIR to its root, then rerun.`,
      };
    }
    throw error;
  }
  let on: boolean;
  try {
    on = await markerAuthorsOn(deps.fs, root);
  } catch (error) {
    if (error instanceof FlagError) {
      return {
        error: `The local overlay cannot be read, so the marker-known-authors flag cannot be read. ${error.message}`,
      };
    }
    throw error;
  }
  return on ? trustFromConfig(context, root) : { value: undefined };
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

export function commentFilterOf(trust: AuthorTrust | undefined): CommentFilter {
  return (comments, what) => {
    if (trust === undefined) {
      return comments;
    }
    const kept = trustedRows(comments, trust, what);
    return "error" in kept ? kept.error : kept.rows;
  };
}

export async function markerCommentFilter(
  context: CommandContext,
): Promise<CommentFilter | string> {
  const trust = await markerTrustFor(context);
  if ("error" in trust) {
    return trust.error;
  }
  return commentFilterOf(trust.value);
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
  const keep = await markerCommentFilter(context);
  if (typeof keep === "string") {
    return { ok: false as const, message: keep, field: "config" };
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
    keep,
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
