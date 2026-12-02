import type { RunResult, RunStatus } from "./idea-run.js";
import type { StepName, Tick } from "./tick.js";

export const TICK_POLL_MS = 30 * 1000;

export const MAX_TICK_PASSES = 2880;

const ENDS: Partial<Record<StepName, RunStatus>> = {
  "record-outcome": "outcome-recorded",
  "awaiting-outcome": "awaiting-outcome",
  blocked: "blocked",
  "needs-judgment": "blocked",
  "needs-info": "blocked",
  "awaiting-judge": "blocked",
  "not-queued": "not-queued",
};

export async function runTicks(
  tick: Pick<Tick, "pass">,
  idea: string,
  sleep: (ms: number) => Promise<void>,
  maxPasses: number = MAX_TICK_PASSES,
): Promise<RunResult> {
  for (let rounds = 1; rounds <= maxPasses; rounds++) {
    const [taken] = await tick.pass(idea);
    const status = taken === undefined ? undefined : ENDS[taken.step];
    if (status !== undefined) {
      return { status, rounds };
    }
    if (taken?.step === "waiting" || taken?.step === "held") {
      await sleep(TICK_POLL_MS);
    }
  }
  return { status: "gave-up", rounds: maxPasses };
}
