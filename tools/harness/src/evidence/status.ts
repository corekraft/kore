// The kore/evidence commit status that binds a pull request's Evidence section to its head commit (ADR 0195).
import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import type { Run } from "./section.js";

/** The commit status context the judge reads. It is not a required check on main. */
export const EVIDENCE_STATUS = "kore/evidence";

export type EvidenceState = "success" | "failure";

export interface StatusInput {
  pr: number;
  /** The `owner/name` the status is posted to. */
  repo: string;
  /** The repository root; gh runs there. */
  root: string;
  /** The head commit the section was written for. */
  head: string;
  state: EvidenceState;
  /** The digest of the section's text, from digestOf. */
  digest: string;
}

/** The state a section's runs earn: success only when every command exits 0. */
export function stateOf(runs: readonly Run[]): EvidenceState {
  return runs.every((run) => run.code === 0) ? "success" : "failure";
}

/**
 * Posts the kore/evidence status on the head commit, carrying the section's digest. A failed post
 * is named; the body is already written by then, so rerunning posts the status again.
 */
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
