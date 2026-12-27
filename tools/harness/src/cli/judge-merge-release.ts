import {
  activeReleaseRun,
  apiFor,
  JudgeError,
  readReleasePull,
  releaseCheckGaps,
  releaseContentProof,
  RELEASE_LABEL,
  type ReleasePull,
  type ReleaseProof,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { releaseFooterPattern } from "./judge-merge-footer.js";
import { squashBodyOf } from "./judge-merge-verdict.js";

export interface ReleaseMerge {
  readonly context: CommandContext;
  readonly root: string;
  readonly repo: string;
  readonly pr: number;
  readonly head: string;
}

type ReleaseTarget = Omit<ReleaseMerge, "head">;

const RECORD =
  "docs/domains/factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md";

const RECOVERY = `the recovery steps in the decision "A release pull request lands through the judge on a release content proof" (${RECORD})`;

const TAGGED_LABEL = "autorelease: tagged";

const WARNING =
  "A release run that finds this label off opens a second release pull request. Do not merge it.";

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const addCommand = (pr: number): string =>
  `gh pr edit ${pr} --add-label "${RELEASE_LABEL}"`;

function stranded(pr: number, what: string): JudgeError {
  return new JudgeError(
    `${what}\nThe label ${RELEASE_LABEL} is left off PR #${pr}. ${WARNING}\nCheck it with \`harness judge release-proof ${pr}\`, and follow ${RECOVERY}.`,
  );
}

function alreadyMerged(pr: number, labels: readonly string[]): JudgeError {
  const what = `PR #${pr} is already merged, so judge merge changed nothing`;
  return labels.includes(RELEASE_LABEL) || labels.includes(TAGGED_LABEL)
    ? new JudgeError(
        `${what}. If the tag of its release does not appear, follow ${RECOVERY}.`,
      )
    : stranded(pr, what);
}

async function failureOf(
  { context, root }: ReleaseMerge,
  args: readonly string[],
): Promise<string | undefined> {
  try {
    const done = await context.deps.runner.run("gh", args, { cwd: root });
    return done.code === 0 ? undefined : done.stderr.trim();
  } catch (error) {
    return messageOf(error);
  }
}

function labelWrite(
  merge: ReleaseMerge,
  flag: "--add-label" | "--remove-label",
): Promise<string | undefined> {
  const { pr, repo } = merge;
  return failureOf(merge, [
    "pr",
    "edit",
    String(pr),
    "--repo",
    repo,
    flag,
    RELEASE_LABEL,
  ]);
}

const apiOf = ({ context, root, repo, pr }: ReleaseTarget) =>
  apiFor(context, root, repo, pr, false);

const pullOf = (merge: ReleaseTarget): Promise<ReleasePull> =>
  readReleasePull(apiOf(merge), merge.repo, merge.pr);

export async function refuseMerged(target: ReleaseTarget): Promise<void> {
  const pull = await pullOf(target);
  if (pull.merged) {
    throw alreadyMerged(target.pr, pull.labels);
  }
}

async function refuseUnready(merge: ReleaseMerge): Promise<void> {
  const { context, root, repo, pr, head } = merge;
  const rerun = `rerun \`harness judge merge ${pr}\``;
  const refusal = (why: string) =>
    new JudgeError(`PR #${pr} was not merged: ${why}`);
  const gaps = await releaseCheckGaps(context, root, repo, pr, head);
  if (gaps.length > 0) {
    throw refusal(
      `check, scan and integration must succeed on head ${head}, but ${gaps.join("; ")}. Wait for them, then ${rerun}.`,
    );
  }
  const run = await activeReleaseRun(apiOf(merge), repo);
  if (run !== undefined) {
    throw refusal(
      `a release run on main is ${run.status} (${run.url}). Wait until it completes, then ${rerun}.`,
    );
  }
  if (!(await pullOf(merge)).labels.includes(RELEASE_LABEL)) {
    throw refusal(
      `the label ${RELEASE_LABEL} is absent. Run \`${addCommand(pr)}\`, then ${rerun}.`,
    );
  }
}

async function takeLabel(merge: ReleaseMerge): Promise<void> {
  const failure = await labelWrite(merge, "--remove-label");
  if (failure !== undefined) {
    const { pr } = merge;
    throw new JudgeError(
      `PR #${pr} was not merged: gh could not remove the label ${RELEASE_LABEL}: ${failure}. If the label is absent now, run \`${addCommand(pr)}\`; then rerun \`harness judge merge ${pr}\`.`,
    );
  }
}

async function afterFailedCall(
  merge: ReleaseMerge,
  failure: string,
): Promise<void> {
  const { pr, head } = merge;
  const failed = `gh pr merge failed for PR #${pr}: ${failure}`;
  let pull: ReleasePull;
  try {
    pull = await pullOf(merge);
  } catch (error) {
    throw stranded(
      pr,
      `${failed}, and the pull request cannot be read: ${messageOf(error)}`,
    );
  }
  if (pull.merged) {
    return;
  }
  const restore = await labelWrite(merge, "--add-label");
  throw new JudgeError(
    restore === undefined
      ? `${failed}. The pull request is not merged, and the label ${RELEASE_LABEL} is back. If the head ${head} moved, rerun \`harness judge merge ${pr}\` to verify the new commit.`
      : `${failed}. The pull request is not merged, and gh could not put the label ${RELEASE_LABEL} back: ${restore}. Run \`${addCommand(pr)}\`, then rerun \`harness judge merge ${pr}\`.`,
  );
}

async function squash(merge: ReleaseMerge, body: string): Promise<void> {
  const { pr, repo, head } = merge;
  const failure = await failureOf(merge, [
    "pr",
    "merge",
    String(pr),
    "--repo",
    repo,
    "--squash",
    "--body",
    body,
    "--match-head-commit",
    head,
  ]);
  if (failure !== undefined) {
    await afterFailedCall(merge, failure);
  }
}

async function proveMerged(merge: ReleaseMerge): Promise<void> {
  const { pr, repo } = merge;
  const unreleased = `PR #${pr} is merged, not released`;
  let proof: ReleaseProof;
  try {
    proof = await releaseContentProof(apiOf(merge), repo, pr);
  } catch (error) {
    throw stranded(pr, `${unreleased}: ${messageOf(error)}`);
  }
  if (!proof.ok) {
    throw stranded(pr, `${unreleased}: rule ${proof.rule}: ${proof.reason}`);
  }
}

async function returnLabel(merge: ReleaseMerge): Promise<void> {
  const failure = await labelWrite(merge, "--add-label");
  if (failure !== undefined) {
    const { pr } = merge;
    throw stranded(
      pr,
      `PR #${pr} is merged, not released: the proof passed, but gh could not put the label back: ${failure}. Run \`${addCommand(pr)}\`, then \`gh workflow run release.yaml --ref main\`.`,
    );
  }
}

export async function mergeRelease(merge: ReleaseMerge): Promise<void> {
  const body = await squashBodyOf(
    merge.context,
    merge.root,
    merge.repo,
    merge.pr,
    () => releaseFooterPattern(merge.context.deps.fs, merge.root),
  );
  await refuseUnready(merge);
  await takeLabel(merge);
  await squash(merge, body);
  await proveMerged(merge);
  await returnLabel(merge);
}
