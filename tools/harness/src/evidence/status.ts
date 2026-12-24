import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { noTestOf } from "./no-test.js";
import type { Run } from "./section.js";

export const EVIDENCE_STATUS = "kore/evidence";

export type EvidenceState = "success" | "failure";

export interface StatusInput {
  pr: number;
  repo: string;
  root: string;
  head: string;
  state: EvidenceState;
  digest: string;
}

export function stateOf(
  runs: readonly Run[],
  failOnNoTest?: readonly Run[],
): EvidenceState {
  const passed =
    runs.every((run) => run.code === 0) &&
    (failOnNoTest === undefined ||
      [...runs, ...failOnNoTest].every((run) => noTestOf(run) === undefined));
  return passed ? "success" : "failure";
}

export async function postEvidenceStatus(
  runner: Runner,
  input: StatusInput,
): Promise<void> {
  const done = await runner.run(
    "gh",
    [
      "api",
      "--method",
      "POST",
      `repos/${input.repo}/statuses/${input.head}`,
      "-f",
      `state=${input.state}`,
      "-f",
      `context=${EVIDENCE_STATUS}`,
      "-f",
      `description=${input.digest}`,
    ],
    { cwd: input.root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh api could not post the ${EVIDENCE_STATUS} status on ${input.head.slice(0, 12)} for PR #${input.pr}: ${done.stderr.trim()}. The Evidence section is already in the body, so nothing needs undoing; rerun harness pr evidence to post the status.`,
    );
  }
}
