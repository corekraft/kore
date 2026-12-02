// The gh steps of a hold or a question (plan 18, #2258): the hold's comment, the decision labels the repository
// lacks created with their description and colour, and one issue edit that adds and removes labels. Each step
// goes through the injected runner. A label already on the repository is never created again, and a failed
// step names what is wrong and the rerun that finishes it, so the rerun adds nothing twice.
import type { Runner } from "../runtime/index.js";
import type { AnswerLabels } from "./answer-hold.js";
import {
  LABEL_SPECS,
  PAUSED_DECISION_LABEL,
  type DecisionLabel,
} from "./answer-labels.js";
import type { AnswerTarget, ApplyResult } from "./answer.js";

/**
 * What gh says when a label create finds the label already there. gh label list is capped at 500, so a label
 * past the cap is listed as missing; its create then says this, and the label is present, not an error.
 */
const ALREADY_EXISTS = /already exists/i;

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;

/** The names gh label list printed, or undefined when it printed no JSON list of labels. */
function namesOf(stdout: string): Set<string> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) {
    return undefined;
  }
  return new Set(
    parsed.flatMap((item: unknown) =>
      isObj(item) && typeof item["name"] === "string" ? [item["name"]] : [],
    ),
  );
}

/** Where editLabels runs: the answer's target, and the rerun its failure messages name (the answer's when none is given). */
export interface LabelTarget extends AnswerTarget {
  readonly rerun?: string;
}

/** Creates each label the repository lacks, with its description and colour; a label it has is left as it is. */
async function createMissing(
  runner: Runner,
  target: AnswerTarget,
  labels: readonly DecisionLabel[],
  rerun: string,
): Promise<string | undefined> {
  if (labels.length === 0) {
    return undefined;
  }
  const listed = await runner.run(
    "gh",
    [
      "label",
      "list",
      "--repo",
      target.repo,
      "--json",
      "name",
      "--limit",
      "500",
    ],
    { cwd: target.cwd },
  );
  if (listed.code !== 0) {
    return `gh label list failed for ${target.repo}: ${listed.stderr.trim()}. Check \`gh auth status\`, then rerun ${rerun}: nothing was labelled.`;
  }
  const existing = namesOf(listed.stdout);
  if (existing === undefined) {
    return `gh label list printed no JSON for ${target.repo}. Rerun ${rerun}: nothing was labelled.`;
  }
  for (const name of labels) {
    if (existing.has(name)) {
      continue;
    }
    const spec = LABEL_SPECS[name];
    const created = await runner.run(
      "gh",
      [
        "label",
        "create",
        name,
        "--repo",
        target.repo,
        "--description",
        spec.description,
        "--color",
        spec.color,
      ],
      { cwd: target.cwd },
    );
    if (created.code !== 0) {
      if (ALREADY_EXISTS.test(created.stderr)) {
        continue;
      }
      return `gh label create failed for ${name}: ${created.stderr.trim()}. Check \`gh auth status\`, then rerun ${rerun}: it creates only the labels still missing.`;
    }
  }
  return undefined;
}

/**
 * Adds and removes decision labels on one issue: the missing ones are created first, then one issue edit
 * makes the change. Nothing to change runs no gh call. The error, when there is one, names the failed step
 * and the rerun the target names (the answer's, unless the caller gives its own).
 */
export async function editLabels(
  runner: Runner,
  target: LabelTarget,
  issue: number,
  add: readonly DecisionLabel[],
  remove: readonly DecisionLabel[],
): Promise<string | undefined> {
  if (add.length === 0 && remove.length === 0) {
    return undefined;
  }
  const rerun = target.rerun ?? "the answer";
  const created = await createMissing(runner, target, add, rerun);
  if (created !== undefined) {
    return created;
  }
  const args = ["issue", "edit", String(issue), "--repo", target.repo];
  for (const name of add) {
    args.push("--add-label", name);
  }
  for (const name of remove) {
    args.push("--remove-label", name);
  }
  const edited = await runner.run("gh", args, { cwd: target.cwd });
  if (edited.code !== 0) {
    return `gh issue edit failed for #${issue}: ${edited.stderr.trim()}. Check \`gh auth status\`, then rerun ${rerun}: it posts nothing twice and finishes the label edit.`;
  }
  return undefined;
}

/**
 * Performs a hold or a question through gh: the comment first, when the action has one, then the label
 * edit. A failed comment labels nothing; a failed edit after the comment names the rerun.
 */
export async function applyLabels(
  runner: Runner,
  target: AnswerTarget,
  action: AnswerLabels,
): Promise<ApplyResult> {
  let commentUrl: string | undefined;
  if (action.comment !== undefined) {
    const posted = await runner.run(
      "gh",
      [
        "issue",
        "comment",
        String(action.issue),
        "--repo",
        target.repo,
        "--body-file",
        "-",
      ],
      { cwd: target.cwd, input: action.comment },
    );
    if (posted.code !== 0) {
      return {
        ok: false,
        error: `gh issue comment failed for #${action.issue}: ${posted.stderr.trim()}. Check \`gh auth status\`, then rerun; nothing was labelled.`,
      };
    }
    commentUrl = posted.stdout.trim();
  }
  const edited = await editLabels(
    runner,
    target,
    action.issue,
    action.add,
    action.remove,
  );
  if (edited !== undefined) {
    return { ok: false, error: edited };
  }
  return { ok: true, commentUrl };
}

/**
 * Lifts a paused decision's pause through gh: decision:paused is removed with one issue edit, before the
 * decision closes or is rejected. The error, when there is one, names the rerun.
 */
export function liftPause(
  runner: Runner,
  target: AnswerTarget,
  issue: number,
): Promise<string | undefined> {
  return editLabels(runner, target, issue, [], [PAUSED_DECISION_LABEL]);
}
