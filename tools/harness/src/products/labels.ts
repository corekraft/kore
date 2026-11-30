// The GitHub side of `products apply` (ADR 0193, #2283). Every gh call goes through
// the injected runner: two reads (the labels, the open issues), then the writes a
// plan names, creates first. A rerun over a labelled repository makes no write.

import type { Runner, RunResult } from "../runtime/index.js";
import { ProductsError } from "./error.js";
import type { LabelPlan, OpenIssue } from "./plan.js";

/** The most one gh list returns here; a list at this size may be cut short, so it is refused. */
export const LIST_LIMIT = 1000;

const RERUN =
  "Check gh auth status, then rerun products apply with the same flags.";
const WRITE_RERUN =
  "Check gh auth status, then rerun products apply with the same flags; labels already in place are skipped.";

export interface ProductRepoState {
  labels: string[];
  issues: OpenIssue[];
}

/** The command a refusal from these reads tells the user to rerun; `products check` names its own. */
const APPLY = "products apply";

/** The `name` of each object in a gh JSON array, or a refusal naming what was being read. */
function namesOf(stdout: string, what: string, command = APPLY): string[] {
  const parsed = parseArray(stdout, what, command);
  return parsed.map((item) => {
    const name = (item as { name?: unknown }).name;
    if (typeof name !== "string") {
      throw unreadable(what, command);
    }
    return name;
  });
}

function parseArray(stdout: string, what: string, command = APPLY): unknown[] {
  try {
    const value: unknown = JSON.parse(stdout);
    if (Array.isArray(value)) {
      return value;
    }
  } catch {
    // Reported below, with the same message as a value that is not an array.
  }
  throw unreadable(what, command);
}

function unreadable(what: string, command = APPLY): ProductsError {
  return new ProductsError(
    `gh returned unreadable output for the ${what}; rerun ${command}.`,
  );
}

/** Runs one gh call in the checkout; a non-zero exit becomes an error naming the command and the rerun. */
async function gh(
  runner: Runner,
  root: string,
  args: readonly string[],
  failure: string,
  rerun: string = RERUN,
): Promise<RunResult> {
  const result = await runner.run("gh", args, { cwd: root });
  if (result.code !== 0) {
    throw new ProductsError(`${failure}: ${result.stderr.trim()}. ${rerun}`);
  }
  return result;
}

/** Reads the repository's label names and its open issues with their labels; the only reads the planner needs. */
export async function readProductState(
  runner: Runner,
  root: string,
  repo: string,
): Promise<ProductRepoState> {
  const labels = await gh(
    runner,
    root,
    [
      "label",
      "list",
      "--repo",
      repo,
      "--limit",
      String(LIST_LIMIT),
      "--json",
      "name",
    ],
    "gh label list failed",
  );
  const labelNames = namesOf(labels.stdout, "repository labels");
  return {
    labels: labelNames,
    issues: await readOpenIssues(runner, root, repo, APPLY),
  };
}

/**
 * Reads the repository's open issues with their label names, in one read. `command` is the
 * command a refusal tells the user to rerun, so each command's messages name themselves.
 */
export async function readOpenIssues(
  runner: Runner,
  root: string,
  repo: string,
  command: string,
): Promise<OpenIssue[]> {
  const issues = await gh(
    runner,
    root,
    [
      "issue",
      "list",
      "--repo",
      repo,
      "--state",
      "open",
      "--limit",
      String(LIST_LIMIT),
      "--json",
      "number,labels",
    ],
    "gh issue list failed",
    `Check gh auth status, then rerun ${command} with the same flags.`,
  );
  const listed = parseArray(issues.stdout, "open issues", command);
  if (listed.length >= LIST_LIMIT) {
    throw new ProductsError(
      `gh listed ${LIST_LIMIT} open issues, the most one read takes, so some may be missing; no label is changed. Page the list before running ${command} again.`,
    );
  }
  return listed.map((item) => issueOf(item, command));
}

function issueOf(item: unknown, command: string): OpenIssue {
  const issue = item as { number?: unknown; labels?: unknown };
  if (typeof issue.number !== "number" || !Array.isArray(issue.labels)) {
    throw unreadable("open issues", command);
  }
  return {
    number: issue.number,
    labels: namesOf(JSON.stringify(issue.labels), "open issues", command),
  };
}

/**
 * Applies a plan: each missing label is created, then each issue gets its adds and
 * removes. Stops at the first gh failure, so a rerun picks up where it stopped.
 */
export async function applyLabelPlan(
  runner: Runner,
  root: string,
  repo: string,
  plan: LabelPlan,
): Promise<void> {
  for (const create of plan.creates) {
    await gh(
      runner,
      root,
      [
        "label",
        "create",
        create.name,
        "--repo",
        repo,
        "--color",
        create.color,
        "--description",
        create.description,
      ],
      `gh label create failed for ${create.name}`,
      WRITE_RERUN,
    );
  }
  for (const write of plan.writes) {
    await gh(
      runner,
      root,
      [
        "issue",
        "edit",
        String(write.number),
        "--repo",
        repo,
        ...write.add.flatMap((label) => ["--add-label", label]),
        ...write.remove.flatMap((label) => ["--remove-label", label]),
      ],
      `gh issue edit failed for issue ${write.number}`,
      WRITE_RERUN,
    );
  }
}
