import { parseWriterMarker } from "../decision/index.js";
import { IdeaError, IdeaRepository } from "../idea/index.js";
import {
  JudgeError,
  loopSelfChangeOn,
  readPr,
  selfChangeCheck,
  type Check,
  type Report,
} from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";

export interface SelfChangeTarget {
  readonly root: string;
  readonly repo: string;
  readonly reviewers: readonly string[];
}

export async function harnessIdeaCheck(
  context: CommandContext,
  main: string,
  ref: string,
): Promise<Check | "harness" | "other"> {
  const { fs, clock } = context.deps;
  try {
    const idea = await new IdeaRepository(fs, clock, main).get(ref);
    return idea.harness === undefined ? "other" : "harness";
  } catch (error) {
    if (!(error instanceof IdeaError)) {
      throw error;
    }
    return {
      result: "fail",
      detail: `the main checkout cannot say whether idea ${ref} changes the loop: ${error.message} Land the idea on main, then rerun.`,
    };
  }
}

function withItem(report: Report, check: Check): Report {
  const { checks } = report;
  if (checks === undefined) {
    return report;
  }
  const challenged = { ...checks, loopChallenge: check };
  return {
    ...report,
    ok: report.ok && check.result === "pass",
    checks: challenged,
    checklist: [
      ...(report.checklist ?? []),
      {
        item: "loop-challenge",
        rule: "judge-loop-challenge",
        mode: "enforce",
        ...check,
      },
    ],
  };
}

export async function guardSelfChange(
  context: CommandContext,
  { root, repo, reviewers }: SelfChangeTarget,
  report: Report,
): Promise<Report> {
  const main = await bundleMainRoot(context.deps);
  const { idea, head, pr } = report;
  if (
    main === undefined ||
    idea === undefined ||
    head === undefined ||
    !(await loopSelfChangeOn(context.deps.fs, main))
  ) {
    return report;
  }
  const kind = await harnessIdeaCheck(context, main, idea);
  if (kind === "other") {
    return report;
  }
  if (kind !== "harness") {
    return withItem(report, kind);
  }
  const view = await readPr(context, root, repo, pr);
  if (view.headSha !== head) {
    throw new JudgeError(
      `The head of PR #${pr} moved while the precheck read it. Rerun \`harness judge precheck ${pr}\`.`,
    );
  }
  return withItem(report, selfChangeCheck(view, reviewers, parseWriterMarker));
}
