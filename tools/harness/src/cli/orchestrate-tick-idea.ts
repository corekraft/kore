import {
  HarnessCli,
  HarnessCliError,
  IdeaRun,
  lightPathFlagOn,
  tickFlagOn,
  type Measured,
  type RunResult,
} from "../orchestrator/index.js";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { paneEndsFor } from "./pane-ends.js";
import { retroHook } from "./orchestrate-retro.js";

const FAILED = 1;
export const OUTCOME_FLAGS = [
  "kind",
  "source",
  "result",
  "evidence",
  "summary",
] as const;

export type RunOnTicks = (
  deps: CliDeps,
  root: string,
  idea: string,
  outcome: Measured | undefined,
) => Promise<RunResult>;

const text = (options: CommandContext["options"], key: string) => {
  const value = options[key];
  return typeof value === "string" ? value : undefined;
};

export const hasOutcomeFlags = (options: CommandContext["options"]) =>
  OUTCOME_FLAGS.some((k) => text(options, k) !== undefined);

function outcomeOf(
  options: CommandContext["options"],
): Measured | undefined | { error: string } {
  const given = OUTCOME_FLAGS.filter((k) => text(options, k) !== undefined);
  if (given.length === 0) {
    return undefined;
  }
  if (given.length < OUTCOME_FLAGS.length) {
    const missing = OUTCOME_FLAGS.filter((k) => !given.includes(k));
    return {
      error: `Incomplete outcome: also pass ${missing.map((k) => `--${k}`).join(", ")}, or none of them to stop after the merge.`,
    };
  }
  return Object.fromEntries(
    OUTCOME_FLAGS.map((k) => [k, text(options, k)]),
  ) as unknown as Measured;
}

export async function runIdea(
  context: CommandContext,
  root: string,
  idea: string,
  onTicks: RunOnTicks,
): Promise<number> {
  const { deps, json, options } = context;
  const fail = (message: string) => {
    const prefix = json ? `${JSON.stringify({ error: message })}\n` : "";
    deps.stderr(`${prefix}${message}\n`);
    return FAILED;
  };
  if (idea.trim() === "") {
    return fail(
      "Empty --idea; pass the idea number from `harness queue next`.",
    );
  }
  const outcome = outcomeOf(options);
  if (outcome !== undefined && "error" in outcome) {
    return fail(outcome.error);
  }
  try {
    const result = (await tickFlagOn(deps.fs, root))
      ? await onTicks(deps, root, idea.trim(), outcome)
      : await legacyRun(deps, root, idea.trim(), outcome);
    deps.stdout(
      json
        ? `${JSON.stringify(result)}\n`
        : `Idea ${idea.trim()}: ${result.status} after ${result.rounds} round${result.rounds === 1 ? "" : "s"}.\n`,
    );
    return result.status === "outcome-recorded" ? 0 : FAILED;
  } catch (error) {
    if (!(error instanceof HarnessCliError)) {
      throw error;
    }
    return fail(error.message);
  }
}

async function legacyRun(
  deps: CliDeps,
  root: string,
  idea: string,
  outcome: Measured | undefined,
): Promise<RunResult> {
  const harness = new HarnessCli(
    deps.runner,
    root,
    deps.fs,
    await paneEndsFor(deps),
  );
  return new IdeaRun(
    harness,
    retroHook(deps, root, harness),
    await lightPathFlagOn(deps.fs, root),
  ).run(idea, outcome);
}
