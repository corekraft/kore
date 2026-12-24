import { parseWriterMarker } from "../decision/index.js";
import {
  GuardrailError,
  modeOf,
  readInventory,
  type Mode,
} from "../guardrail/index.js";
import { IdeaError, IdeaRepository } from "../idea/index.js";
import {
  carryOf,
  challengedHeads,
  ignoredVerdictLine,
  JudgeError,
  loopSelfChangeOn,
  readChangeCommits,
  readPr,
  selfChangeCheck,
  trustOf,
  type Check,
  type Report,
} from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";

export interface SelfChangeTarget {
  readonly root: string;
  readonly repo: string;
  readonly reviewers: readonly string[];
}

export async function mayChangeTheLoop(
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

const RULE = "judge-loop-challenge";

async function challengeMode(
  { deps }: CommandContext,
  main: string,
): Promise<Mode> {
  try {
    const read = (path: string) => deps.fs.readFile(path);
    return modeOf(await readInventory(read, main), RULE);
  } catch (error) {
    if (!(error instanceof GuardrailError)) {
      throw error;
    }
    throw new JudgeError(
      `${error.message} The judge reads the loop-challenge mode from the inventory; fix it, then rerun.`,
    );
  }
}

function withItem(report: Report, check: Check, mode: Mode): Report {
  const { checks } = report;
  if (checks === undefined) {
    return report;
  }
  const challenged = { ...checks, loopChallenge: check };
  const item = {
    item: "loop-challenge" as const,
    rule: RULE,
    mode,
    ...check,
  };
  const failed = check.result !== "pass";
  return {
    ...report,
    ok: report.ok && !(failed && mode === "enforce"),
    checks: challenged,
    checklist: [...(report.checklist ?? []), item],
    ...(failed && mode === "audit"
      ? { audited: [...(report.audited ?? []), item] }
      : {}),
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
  const commits = await readChangeCommits(context.deps.runner, {
    root,
    repo,
    pr,
  });
  const carry = await carryOf(context.deps, root, view);
  const trust = await trustOf(context.deps.fs, root);
  const heads = await challengedHeads(root, view, reviewers, trust, {
    ...carry,
    runner: context.deps.runner,
    repo,
  });
  const left = ignoredVerdictLine(view.comments, trust, pr);
  if (left !== undefined) {
    context.deps.stderr(`${left}\n`);
  }
  return withItem(
    report,
    selfChangeCheck(view, reviewers, parseWriterMarker, commits, {
      trust,
      heads,
    }),
    await challengeMode(context, main),
  );
}
