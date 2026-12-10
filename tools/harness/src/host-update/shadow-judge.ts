import type { Runner } from "../runtime/index.js";
import { judgeRange } from "./accept-rule.js";
import { readAppliedCommit } from "./applied-commit.js";
import { MAIN_REF, syncBareClone } from "./bare-clone.js";
import { readCommitFacts } from "./history.js";
import { HostUpdateReadError } from "./read-error.js";
import type { ShadowLine } from "./shadow-record.js";
import { rangeFields } from "./shadow-verdict.js";

const NO_APPLIED_COMMIT = "no applied commit is recorded on the host";

type CommitSource = NonNullable<Parameters<typeof readCommitFacts>[3]>;

export interface HostJudgeInput {
  runner: Runner;
  source: CommitSource;
  judge: string;
  paths: { applied: string; clone: string };
}

export type HostJudgment = Pick<
  ShadowLine,
  "applied" | "head" | "verdict" | "reasons" | "held" | "heldCount" | "apply"
>;

export async function judgeHost(input: HostJudgeInput): Promise<HostJudgment> {
  let applied: string | null = null;
  let head: string | null = null;
  try {
    const appliedCommit = await readAppliedCommit(input.paths.applied);
    if (appliedCommit === undefined) {
      return {
        applied: null,
        head: null,
        verdict: "hold",
        reasons: [NO_APPLIED_COMMIT],
        held: [],
        heldCount: 0,
        apply: [],
      };
    }
    applied = appliedCommit;
    head = await syncBareClone(input.runner, input.paths.clone);
    const commits = await readCommitFacts(
      input.runner,
      input.paths.clone,
      { main: MAIN_REF, since: applied },
      input.source,
    );
    const range = judgeRange({ applied, commits, judge: input.judge });
    return { applied, head, ...rangeFields(range) };
  } catch (error) {
    if (!(error instanceof HostUpdateReadError)) {
      throw error;
    }
    return {
      applied,
      head,
      verdict: "error",
      reasons: [error.message],
      held: [],
      heldCount: 0,
      apply: [],
    };
  }
}
