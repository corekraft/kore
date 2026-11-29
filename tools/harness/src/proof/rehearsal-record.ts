// The evidence record of one proof rehearsal, tied to the head commit it ran at (plan 18, Step 7; ADR 0195).
// Pure: the tests, the render results and the time come in; nothing is run, read or written here.
import type { Run } from "../evidence/index.js";
import { ProofError } from "./error.js";
import type { RenderComparison } from "./render-compare.js";

export interface RehearsalInput {
  /** The flag the rehearsal ran for. */
  flag: string;
  /** The pull request's head commit as its full 40-character SHA; the record is tied to it. */
  head: string;
  /** The tests the rehearsal ran at the head, each with its exit code and output, as the Run part records them. */
  tests: readonly Run[];
  /** The flag-off render compared with main's render. */
  offRender: RenderComparison;
  /** Whether the flag-on render completed. */
  onRenderOk: boolean;
  /** When the rehearsal ran. */
  at: Date;
}

export interface RehearsalRecord {
  flag: string;
  head: string;
  tests: Run[];
  offRenderIdentical: boolean;
  onRenderOk: boolean;
  recordedAt: string;
}

const FULL_SHA = /^[0-9a-f]{40}$/;

/**
 * Builds the record of one rehearsal. Refuses, with what to fix, a record with no flag or with a
 * head that is not a full lowercase 40-character commit SHA, since the record means nothing unless
 * it is tied to that commit.
 */
export function buildRehearsalRecord(input: RehearsalInput): RehearsalRecord {
  if (input.flag.trim() === "") {
    throw new ProofError(
      "The rehearsal record names no flag, so it cannot say what was rehearsed. Pass the flag's name, then build the record again.",
    );
  }
  if (!FULL_SHA.test(input.head)) {
    throw new ProofError(
      `The rehearsal record needs the head commit as a full 40-character SHA, such as the headRefOid that gh pr view returns, and got "${input.head}". Pass the head's full SHA, then build the record again.`,
    );
  }
  return {
    flag: input.flag,
    head: input.head,
    tests: [...input.tests],
    offRenderIdentical: input.offRender.identical,
    onRenderOk: input.onRenderOk,
    recordedAt: input.at.toISOString(),
  };
}
