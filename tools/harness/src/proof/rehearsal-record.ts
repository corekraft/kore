import type { Run } from "../evidence/index.js";
import { ProofError } from "./error.js";
import type { RenderComparison } from "./render-compare.js";

export interface RehearsalInput {
  flag: string;
  head: string;
  tests: readonly Run[];
  offRender: RenderComparison;
  onRenderOk: boolean;
  at: Date;
}

export const OFF_RENDER_SCOPE = "charts";
export const OFF_RENDER_NOTE =
  "The flag-off render comparison covers charts only: kore platform render --offline renders each chart with helm template and skips raw manifest components, so manifests are not compared (#2466).";

export interface RehearsalRecord {
  flag: string;
  head: string;
  tests: Run[];
  offRenderIdentical: boolean;
  offRenderScope: typeof OFF_RENDER_SCOPE;
  offRenderNote: string;
  onRenderOk: boolean;
  recordedAt: string;
}

const FULL_SHA = /^[0-9a-f]{40}$/;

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
    offRenderScope: OFF_RENDER_SCOPE,
    offRenderNote: OFF_RENDER_NOTE,
    onRenderOk: input.onRenderOk,
    recordedAt: input.at.toISOString(),
  };
}
