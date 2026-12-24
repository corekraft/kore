import type { CommandContext } from "../runtime/index.js";
import {
  fullRunListArgs,
  fullWorkflowPresent,
  gatherAppChecks,
  gatherChecks,
  ignoredVerdictLine,
  isLightPullRequest,
  lightHeadsOf,
  trustOf,
  withLightReview,
  type AppChecks,
  type GatherTarget,
  type PrView,
  JudgeError,
  type FullRunRow,
  verdictHeads,
} from "../judge/index.js";
import { QueueError } from "./queue-error.js";
import { gh } from "./queue-gh.js";

export interface Pull {
  readonly pr: number;
  readonly head: string;
  readonly base: string;
}

export interface EvidenceScope {
  readonly context: CommandContext;
  readonly repo: string;
  readonly root: string;
  readonly carryOn: boolean;
}

const EVIDENCE_CONTEXT = "kore/evidence";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function jsonAt(
  { context, root }: EvidenceScope,
  path: string,
  unreadable: string,
): Promise<unknown> {
  const text = await gh(context, ["api", path], root);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new QueueError(`${unreadable}; rerun the command.`);
  }
}

async function stateAt(
  scope: EvidenceScope,
  sha: string,
): Promise<string | undefined> {
  const body = await jsonAt(
    scope,
    `repos/${scope.repo}/commits/${sha}/status`,
    `gh returned unreadable commit status for ${sha.slice(0, 7)}`,
  );
  const list =
    isRecord(body) && Array.isArray(body["statuses"]) ? body["statuses"] : [];
  const evidence = list
    .filter(isRecord)
    .find((status) => status["context"] === EVIDENCE_CONTEXT);
  const state = evidence?.["state"];
  return typeof state === "string" ? state : undefined;
}

async function earlierShasOf(
  scope: EvidenceScope,
  pull: Pull,
): Promise<string[] | undefined> {
  const commits = await jsonAt(
    scope,
    `repos/${scope.repo}/pulls/${pull.pr}/commits?per_page=100`,
    `gh returned unreadable commits for PR #${pull.pr}`,
  );
  const shas = (Array.isArray(commits) ? commits : [])
    .filter(isRecord)
    .map((commit) => commit["sha"])
    .filter((sha): sha is string => typeof sha === "string");
  if (!shas.includes(pull.head)) {
    return undefined;
  }
  return shas.reverse().filter((sha) => sha !== pull.head);
}

export async function evidenceAt(
  scope: EvidenceScope,
  pull: Pull,
): Promise<string | undefined> {
  const headState = await stateAt(scope, pull.head);
  if (headState !== undefined) {
    return headState === "success" ? pull.head : undefined;
  }
  if (!scope.carryOn) {
    return undefined;
  }
  const earlier = await earlierShasOf(scope, pull);
  if (earlier === undefined) {
    return undefined;
  }
  const carried = await verdictHeads(scope.context.deps.runner, {
    root: scope.root,
    repo: scope.repo,
    base: pull.base,
    head: pull.head,
    earlierHeads: earlier,
    carryOn: true,
  });
  for (const sha of earlier) {
    const state = await stateAt(scope, sha);
    if (state !== undefined) {
      return state === "success" && carried.includes(sha)
        ? pull.head
        : undefined;
    }
  }
  return undefined;
}

export async function judgeRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof JudgeError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
}

function runRowsOf(text: string, args: string[]): FullRunRow[] {
  let rows: unknown;
  try {
    rows = JSON.parse(text);
  } catch {
    rows = undefined;
  }
  if (!Array.isArray(rows)) {
    throw new QueueError(
      `gh returned an unreadable run list: run \`gh ${args.join(" ")}\` by hand to see what it printed, then rerun the command.`,
    );
  }
  return rows.filter(isRecord);
}

export async function fullRunsOf(
  context: CommandContext,
  repo: string,
  root: string,
  app: boolean,
): Promise<FullRunRow[]> {
  if (app && !(await fullWorkflowPresent(context.deps.runner, root, repo))) {
    return [];
  }
  const args = fullRunListArgs(repo);
  return runRowsOf(await gh(context, args, root), args);
}

interface ChecksScope {
  readonly context: CommandContext;
  readonly root: string;
  readonly mode: { readonly app: boolean };
}

type Checks = AppChecks["checks"];

export async function checksOf(
  { context, root, mode }: ChecksScope,
  target: GatherTarget,
  view: PrView,
  reviewers: string[],
): Promise<Checks> {
  const { runner } = context.deps;
  const trust = await trustOf(context.deps.fs, root);
  const scoped = trust === undefined ? target : { ...target, trust };
  if (mode.app) {
    const app = await gatherAppChecks(runner, root, scoped, view, reviewers);
    return app.checks;
  }
  const gathered = await gatherChecks(runner, root, scoped, view, reviewers);
  const light = await isLightPullRequest(
    context,
    root,
    target.repo,
    target.pr,
    view,
  );
  const heads = light
    ? await lightHeadsOf(
        { runner, root, repo: target.repo },
        view,
        reviewers,
        target.carry,
        trust,
      )
    : [view.headSha];
  const left = light
    ? ignoredVerdictLine(view.comments, trust, target.pr)
    : undefined;
  if (left !== undefined) {
    context.deps.stderr(`${left}\n`);
  }
  return withLightReview(gathered, view, light, heads, trust);
}
