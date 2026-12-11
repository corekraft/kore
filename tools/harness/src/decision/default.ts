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
import {
  decideDefault,
  type DefaultInput,
  type DefaultOutcome,
} from "./default-rule.js";

const COMMAND = "decision default";

export interface DueDecision {
  readonly rule: Omit<DefaultInput, "twoWayOn">;
  readonly posted: readonly string[];
  readonly graph: readonly IssueInput[];
}

export type DefaultRun =
  | {
      readonly defaultOn: true;
      readonly twoWayOn: boolean;
      readonly noDefaultAdvisorOn?: boolean;
      readonly doubtOn?: boolean;
      readonly moneyScreenOn?: boolean;
      readonly zeroCostOn?: boolean;
      readonly moneyOnlyOn?: boolean;
      readonly env: Readonly<Record<string, string | undefined>>;
    }
  | {
      readonly defaultOn: false;
      readonly twoWayOn: boolean;
      readonly off: AuditFlag;
      readonly noDefaultAdvisorOn?: boolean;
      readonly doubtOn?: boolean;
      readonly moneyScreenOn?: boolean;
      readonly zeroCostOn?: boolean;
      readonly moneyOnlyOn?: boolean;
      readonly env: Readonly<Record<string, string | undefined>>;
    };

export interface DefaultLedger {
  readonly recorded: (
    number: number,
    wouldDefault: boolean,
  ) => Promise<boolean>;
  readonly record: (event: {
    number: number;
    wouldDefault: boolean;
    occurredAt: string;
    label: string | undefined;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
  readonly held: (number: number) => Promise<boolean>;
  readonly hold: (event: {
    number: number;
    occurredAt: string;
    label: string | undefined;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export interface DefaultTarget {
  readonly repo: string;
  readonly cwd: string;
}

export interface DefaultPorts {
  readonly runner: Runner;
  readonly target: DefaultTarget;
  readonly ledger: DefaultLedger;
}

export type DefaultAction =
  | "would-default"
  | "defaulted"
  | "one-way"
  | "advisor"
  | "advisor-challenger"
  | "none";

export interface DefaultResult {
  readonly issue: number;
  readonly action: DefaultAction;
  readonly reasons: readonly string[];
  readonly avoidModels?: readonly string[];
  readonly error?: string;
  readonly labelled?: true;
}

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

async function defaultOne(
  ports: DefaultPorts,
  run: DefaultRun,
  decision: DueDecision,
): Promise<DefaultResult> {
  const { issue } = decision.rule;
  const outcome = decideDefault({
    ...decision.rule,
    twoWayOn: run.defaultOn ? run.twoWayOn : true,
    ...(run.noDefaultAdvisorOn === true ? { noDefaultAdvisorOn: true } : {}),
    ...(run.doubtOn === true ? { doubtOn: true } : {}),
    ...(run.moneyScreenOn === true ? { moneyScreenOn: true } : {}),
    ...(run.zeroCostOn === true ? { zeroCostOn: true } : {}),
    ...(run.moneyOnlyOn === true ? { moneyOnlyOn: true } : {}),
  });
  if (outcome.outcome === "advisor") {
    return { issue, action: "advisor", reasons: outcome.reasons };
  }
  if (outcome.outcome === "advisor-challenger") {
    return {
      issue,
      action: "advisor-challenger",
      reasons: outcome.reasons,
      avoidModels: outcome.avoidModels,
    };
  }
  if (
    outcome.outcome === "wait" ||
    (outcome.outcome === "one-way" && !run.defaultOn)
  ) {
    return { issue, action: "none", reasons: outcome.reasons };
  }
  if (outcome.outcome === "one-way") {
    return handOver(ports, run, decision, outcome);
  }
  return takeDefault(ports, run, decision, outcome.option, outcome.reasons);
}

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

function categoryOf(rule: DueDecision["rule"]): string | undefined {
  const brief = rule.brief;
  return brief !== undefined && "brief" in brief
    ? brief.brief.category
    : undefined;
}

const RERUN = "`harness decision default`";

type OneWay = Extract<DefaultOutcome, { readonly outcome: "one-way" }>;

async function handOver(
  ports: DefaultPorts,
  run: DefaultRun,
  decision: DueDecision,
  outcome: OneWay,
): Promise<DefaultResult> {
  const { issue } = decision.rule;
  const { reasons } = outcome;
  const comment: DefaultComment =
    outcome.unlabelled === true
      ? { kind: "one-way-unlabelled", reasons }
      : { kind: "one-way", reasons };
  const failure =
    (await postComment(ports, run, decision, comment)) ??
    (outcome.money === true ? await recordHold(ports, decision) : undefined) ??
    (outcome.unlabelled === true
      ? undefined
      : await editLabels(
          ports.runner,
          { ...ports.target, rerun: RERUN },
          issue,
          [ONE_WAY_WAIT_LABEL],
          [],
        ));
  if (failure !== undefined) {
    return { issue, action: "one-way", reasons, error: failure };
  }
  return {
    issue,
    action: "one-way",
    reasons,
    ...(outcome.unlabelled === true ? {} : { labelled: true as const }),
  };
}

async function recordHold(
  ports: DefaultPorts,
  decision: DueDecision,
): Promise<string | undefined> {
  const { issue, now } = decision.rule;
  if (await ports.ledger.held(issue)) {
    return undefined;
  }
  const written = await ports.ledger.hold({
    number: issue,
    occurredAt: now,
    label: categoryOf(decision.rule),
  });
  if (written.ok) {
    return undefined;
  }
  return `The money hold for #${issue} was posted, but decision.routed was not recorded: ${written.message}. Fix the cause, then rerun \`harness decision default\`: it posts nothing twice, records the event and adds the label.`;
}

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
    label: categoryOf(decision.rule),
  });
  if (written.ok) {
    return undefined;
  }
  return `The default for #${issue} was posted, but decision.defaulted was not recorded: ${written.message}. Fix the cause, then rerun \`harness decision default\`: it posts nothing twice and records only the event.`;
}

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
