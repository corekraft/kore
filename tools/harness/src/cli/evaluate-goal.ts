import type { ReadGoal } from "../evaluate/index.js";
import { goalNumbers, type GoalWindow } from "../goal/index.js";
import { IdeaError } from "../idea/index.js";
import { JudgeError, loopSelfChangeOn } from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { readScorecardSource } from "./flow-scorecard-reads.js";
import { repoOf } from "./judge-shared.js";

const DAY_MS = 86_400_000;
const COVERED_DAYS = 14;

async function flagOn(
  { deps }: CommandContext,
  main: string,
): Promise<boolean> {
  try {
    return await loopSelfChangeOn(deps.fs, main);
  } catch (error) {
    if (error instanceof JudgeError) {
      throw new IdeaError(error.message);
    }
    throw error;
  }
}

export async function goalReader(
  context: CommandContext,
): Promise<ReadGoal | undefined> {
  const main = await bundleMainRoot(context.deps);
  if (main === undefined) {
    throw new IdeaError(
      "Cannot find the main checkout from the harness bundle's location, so the loop-self-change flag cannot be read. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  if (!(await flagOn(context, main))) {
    return undefined;
  }
  return async (changedAt, windowDays) => {
    if (windowDays > COVERED_DAYS) {
      return {
        unjudged: `the scorecard reads cover a window of at most ${COVERED_DAYS} days`,
      };
    }
    const repo = await repoOf(context);
    const measured = async (window: GoalWindow, readAt: Date) => {
      const source = await readScorecardSource(context, repo, readAt);
      if ("error" in source) {
        throw new IdeaError(
          `The goal could not be read, so nothing was recorded: ${source.error}`,
        );
      }
      return goalNumbers(source.facts, window);
    };
    const span = windowDays * DAY_MS;
    const at = changedAt.toISOString();
    const start = new Date(changedAt.getTime() - span);
    const end = new Date(changedAt.getTime() + span);
    const before = await measured(
      { from: start.toISOString(), to: at },
      changedAt,
    );
    const after = await measured({ from: at, to: end.toISOString() }, end);
    return { before, after };
  };
}
