// The decision default (plan 18, #2264): the default taken on silence for each due decision. The pure rule
// (default-rule.ts) decides each one; this module performs the outcome through the injected runner and the
// ledger port. In audit (decision-default-on-silence off) a default posts and records what it would do and
// changes nothing else. Acting, a default posts, records, then closes; a failed re-check labels the decision
// decision:one-way-wait and posts why. It never activates a flag, merges a pull request or dispatches a workflow.
import type { IssueInput } from "../plan/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { editLabels } from "./answer-hold-apply.js";
import { ONE_WAY_WAIT_LABEL } from "./answer-labels.js";
import {
  isPostedDefault,
  renderDefaultComment,
  type AuditFlag,
  type DefaultComment,
  type UnblockSummary,
} from "./default-comment.js";
import { decideDefault, type DefaultInput } from "./default-rule.js";

/** The command a default's sender line names. */
const COMMAND = "decision default";

/** One open decision the caller read: the rule's input without the two-way flag, its comments, and the graph the unblock counter walks. */
export interface DueDecision {
  readonly rule: Omit<DefaultInput, "twoWayOn">;
  /** The bodies of every comment on the decision's issue, read to find the comment a rerun already posted. */
  readonly posted: readonly string[];
  /** The plan graph's issues, which the unblock counter walks to find the dependents and the ready issues. */
  readonly graph: readonly IssueInput[];
}

/** The flags and the spawn environment one run reads. Acting needs both flags on; an audit names the flag that holds it back. */
export type DefaultRun =
  | {
      readonly defaultOn: true;
      /** decision-two-way-check: the route stands only when on. */
      readonly twoWayOn: boolean;
      /** The spawn environment the sender line is read from. */
      readonly env: Readonly<Record<string, string | undefined>>;
    }
  | {
      readonly defaultOn: false;
      /** decision-two-way-check, as read. Audit reads the route as if it were on. */
      readonly twoWayOn: boolean;
      /** The flag that holds the run to audit: the one that is off. */
      readonly off: AuditFlag;
      readonly env: Readonly<Record<string, string | undefined>>;
    };

/** The ledger a default writes decision.defaulted to, and reads to find an event a rerun already recorded. */
export interface DefaultLedger {
  /** Whether the ledger holds decision.defaulted for this issue with this wouldDefault flag. */
  readonly recorded: (
    number: number,
    wouldDefault: boolean,
  ) => Promise<boolean>;
  /** Appends decision.defaulted. */
  readonly record: (event: {
    number: number;
    wouldDefault: boolean;
    occurredAt: string;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

/** The repository and directory the gh calls run against: the shape of AnswerTarget, which editLabels takes. */
export interface DefaultTarget {
  readonly repo: string;
  readonly cwd: string;
}

/** The ports a default reaches GitHub through the runner and the ledger through its port. */
export interface DefaultPorts {
  readonly runner: Runner;
  readonly target: DefaultTarget;
  readonly ledger: DefaultLedger;
}

/** What the rule decided for a decision: `defaulted` closed it, `would-default` only audited it, `one-way` labelled it, `none` touched nothing. */
export type DefaultAction = "would-default" | "defaulted" | "one-way" | "none";

/** One decision's result. `error` is set when a step failed: it says what is wrong and the rerun that finishes the decision. */
export interface DefaultResult {
  readonly issue: number;
  readonly action: DefaultAction;
  /** The reasons the rule gave: why it waits, why it is one-way, or the route's reasons for a default. */
  readonly reasons: readonly string[];
  readonly error?: string;
}

/**
 * Decides and performs the default for each due decision, in turn, so one failure does not stop the next. A
 * decision that waits is left alone with no call at all. A rerun posts and records nothing twice, and finds what
 * a failed run left out.
 */
export async function defaultDecisions(
  ports: DefaultPorts,
  run: DefaultRun,
  decisions: readonly DueDecision[],
): Promise<DefaultResult[]> {
  const results: DefaultResult[] = [];
  for (const decision of decisions) {
    results.push(await defaultOne(ports, run, decision));
  }
  return results;
}

/** Decides one decision, then performs what the rule chose for it. */
async function defaultOne(
  ports: DefaultPorts,
  run: DefaultRun,
  decision: DueDecision,
): Promise<DefaultResult> {
  const { issue } = decision.rule;
  // Audit reads the route as if the two-way check were on, so it shows the check's own door even while it is off.
  const outcome = decideDefault({
    ...decision.rule,
    twoWayOn: run.defaultOn ? run.twoWayOn : true,
  });
  if (
    outcome.outcome === "wait" ||
    (outcome.outcome === "one-way" && !run.defaultOn)
  ) {
    return { issue, action: "none", reasons: outcome.reasons };
  }
  if (outcome.outcome === "one-way") {
    return handOver(ports, run, decision, outcome.reasons);
  }
  return takeDefault(ports, run, decision, outcome.option, outcome.reasons);
}

/**
 * Takes a due default: the comment, then decision.defaulted, then the close when acting. A failed step stops
 * the rest, so a rerun finishes the decision without posting or recording anything twice.
 */
async function takeDefault(
  ports: DefaultPorts,
  run: DefaultRun,
  decision: DueDecision,
  option: string,
  reasons: readonly string[],
): Promise<DefaultResult> {
  const { issue } = decision.rule;
  const unblock = unblockFor(issue, decision.graph);
  const comment: DefaultComment = run.defaultOn
    ? { kind: "defaulted", option, unblock }
    : { kind: "would-default", option, off: run.off, unblock };
  const action = run.defaultOn ? "defaulted" : "would-default";
  const failure =
    (await postComment(ports, run, decision, comment)) ??
    (await recordDefault(ports, decision, !run.defaultOn)) ??
    (run.defaultOn ? await closeIssue(ports, issue) : undefined);
  return failure === undefined
    ? { issue, action, reasons }
    : { issue, action, reasons, error: failure };
}

/** The rerun a failed label edit names: `harness decision default`, which the label edit's own message would not say. */
const RERUN = "`harness decision default`";

/** A failed re-check: the reasons are posted, then the decision is labelled decision:one-way-wait and stays open. */
async function handOver(
  ports: DefaultPorts,
  run: DefaultRun,
  decision: DueDecision,
  reasons: readonly string[],
): Promise<DefaultResult> {
  const { issue } = decision.rule;
  const failure =
    (await postComment(ports, run, decision, { kind: "one-way", reasons })) ??
    (await editLabels(
      ports.runner,
      { ...ports.target, rerun: RERUN },
      issue,
      [ONE_WAY_WAIT_LABEL],
      [],
    ));
  return failure === undefined
    ? { issue, action: "one-way", reasons }
    : { issue, action: "one-way", reasons, error: failure };
}

/** The open issues the decision unblocks, sorted, from the unblock counter over the graph. */
function unblockFor(
  issue: number,
  graph: readonly IssueInput[],
): UnblockSummary {
  const counted = unblockOf(issue, unblockInputOf(graph));
  return {
    dependents: sorted(counted.dependents),
    ready: sorted(counted.ready),
  };
}

const sorted = (numbers: ReadonlySet<number>): number[] =>
  [...numbers].sort((a, b) => a - b);

/** Posts the sender-lined comment, unless one of its kind is already on the issue. Returns the failure, if any. */
async function postComment(
  ports: DefaultPorts,
  run: DefaultRun,
  decision: DueDecision,
  comment: DefaultComment,
): Promise<string | undefined> {
  const { issue } = decision.rule;
  if (isPostedDefault(decision.posted, comment.kind)) {
    return undefined;
  }
  const signed = signedBody(run.env, COMMAND, renderDefaultComment(comment));
  if ("error" in signed) {
    return `The default comment for #${issue} was not posted: ${signed.error}. Fix the sender line, then rerun \`harness decision default\`.`;
  }
  const posted = await ports.runner.run(
    "gh",
    [
      "issue",
      "comment",
      String(issue),
      "--repo",
      ports.target.repo,
      "--body-file",
      "-",
    ],
    { cwd: ports.target.cwd, input: signed.body },
  );
  if (posted.code !== 0) {
    return `gh issue comment failed for #${issue}: ${posted.stderr.trim()}. Check \`gh auth status\`, then rerun \`harness decision default\`: nothing was closed or relabelled.`;
  }
  return undefined;
}

/** Records decision.defaulted, unless the ledger already holds it for this flag. Returns the failure, if any. */
async function recordDefault(
  ports: DefaultPorts,
  decision: DueDecision,
  wouldDefault: boolean,
): Promise<string | undefined> {
  const { issue, now } = decision.rule;
  if (await ports.ledger.recorded(issue, wouldDefault)) {
    return undefined;
  }
  const written = await ports.ledger.record({
    number: issue,
    wouldDefault,
    occurredAt: now,
  });
  if (written.ok) {
    return undefined;
  }
  return `The default for #${issue} was posted, but decision.defaulted was not recorded: ${written.message}. Fix the cause, then rerun \`harness decision default\`: it posts nothing twice and records only the event.`;
}

/** Closes the decision. Returns the failure, if any; a rerun closes it without posting anything new. */
async function closeIssue(
  ports: DefaultPorts,
  issue: number,
): Promise<string | undefined> {
  const closed = await ports.runner.run(
    "gh",
    ["issue", "close", String(issue), "--repo", ports.target.repo],
    { cwd: ports.target.cwd },
  );
  if (closed.code === 0) {
    return undefined;
  }
  return `gh issue close failed for #${issue}: ${closed.stderr.trim()}. Check \`gh auth status\`, then rerun \`harness decision default\`: it posts nothing twice and closes the issue.`;
}
