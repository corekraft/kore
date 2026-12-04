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

async function mayChangeTheLoop(
  context: CommandContext,
  main: string,
  ref: string,
): Promise<boolean> {
  const { fs, clock } = context.deps;
  try {
    const idea = await new IdeaRepository(fs, clock, main).get(ref);
    return idea.harness !== undefined;
  } catch (error) {
    if (!(error instanceof IdeaError)) {
      throw error;
    }
    return true;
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
  const { idea, head, pr } = report;
  if (idea === undefined || head === undefined) {
    return report;
  }
  const main = await bundleMainRoot(context.deps);
  if (main === undefined) {
    throw new JudgeError(
      "Cannot find the main checkout from the harness bundle's location, so the loop-self-change flag cannot be read. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  if (!(await loopSelfChangeOn(context.deps.fs, main))) {
    return report;
  }
  if (!(await mayChangeTheLoop(context, main, idea))) {
    return report;
  }
  const view = await readPr(context, root, repo, pr);
  if (view.headSha !== head) {
    throw new JudgeError(
      `The head of PR #${pr} moved while the precheck read it. Rerun \`harness judge precheck ${pr}\`.`,
    );
  }
  return withItem(report, selfChangeCheck(view, reviewers, parseWriterMarker));
}
