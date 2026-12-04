import type { CommandContext } from "../runtime/index.js";
import { charterReview } from "./charter.js";
import { parseDiff } from "./diff.js";
import { JudgeError } from "./errors.js";
import type { Report } from "./precheck.js";
import { apiFor, gh, readDiff, readPr } from "./pr-read.js";

export interface CharterTarget {
  readonly root: string;
  readonly repo: string;
  readonly owner: string;
}

export async function guardCharter(
  context: CommandContext,
  { root, repo, owner }: CharterTarget,
  report: Report,
): Promise<Report> {
  const { pr, head } = report;
  if (head === undefined) {
    return report;
  }
  const view = await readPr(context, root, repo, pr);
  if (view.headSha !== head) {
    throw new JudgeError(
      `The head of PR #${pr} moved while the precheck read it. Rerun \`harness judge precheck ${pr}\`.`,
    );
  }
  const read = await readDiff(context, root, repo, pr, view);
  const charter = await charterReview({
    api: apiFor(context, root, repo, pr, read.local),
    gh: (args) => gh(context, root, repo, args, pr),
    repo,
    owner,
    pr,
    files: parseDiff(read.text),
    view,
  });
  return { ...report, ok: report.ok && charter.result !== "fail", charter };
}
