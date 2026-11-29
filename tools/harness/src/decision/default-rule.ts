// The default taken on silence (ADR 0191, plan 18 Step 2): a pure decision about one open decision.
// A decision is due once the later of its default date (the start of that day, UTC) and its posting
// time plus DEFAULT_PERIOD_HOURS has passed. Silence is broken by any owner reply the classifier
// reads as an answer, posted after the brief. A due, silent decision is re-checked against the
// current matcher, reserved list and verdicts, and any failure makes it one-way with its reasons.
// The rule reads its inputs and returns an outcome; it never edits an issue, a flag or the ledger.
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import type { BriefResult } from "./brief.js";
import { briefDigest, parseVerdict } from "./markers.js";
import { decisionRoute } from "./two-way-check.js";

/** The hours past a brief's posting time before its decision is due: the owner's period, set 2026-11-29. */
export const DEFAULT_PERIOD_HOURS = 24;

const HOUR_MS = 60 * 60 * 1000;

/** One owner comment the rule reads: its body, its own time, and the issue it was posted on. */
export interface OwnerComment {
  readonly body: string;
  readonly at: string;
  /**
   * The decision's own issue, or the owner-items issue for a reply that names the decision. The
   * caller keeps only the owner-items replies that name it, so the rule reads what it is given.
   */
  readonly issue: number;
}

export interface DefaultInput {
  readonly issue: number;
  /** The instant the rule runs, as an ISO 8601 time. */
  readonly now: string;
  /** When the brief was posted, as an ISO 8601 time. */
  readonly postedAt: string;
  /** The brief's body as it stands now; a verdict must carry its digest to count. */
  readonly body: string;
  /** The brief parsed from the body, or undefined when the question is no brief. */
  readonly brief: BriefResult | undefined;
  /** Whether the decision carries the paused label. */
  readonly paused: boolean;
  /** The owner's comments since the brief was posted, on the decision's issue and on the owner-items issue. */
  readonly comments: readonly OwnerComment[];
  /** The matcher's result for the question: a category name, or undefined when it matches nothing. */
  readonly matched: string | undefined;
  /** The reserved category names in force. */
  readonly reserved: readonly string[];
  /** The raw bodies of the verdicts on record; each is read by parseVerdict. */
  readonly verdicts: readonly string[];
  /** The session that wrote the brief. */
  readonly author: string;
  /** Whether decision-two-way-check is on; with it off a due two-way door is one-way (#2254). */
  readonly twoWayOn: boolean;
}

/**
 * What to do with one open decision: `default` closes it on its recommended option; `wait` leaves
 * it open for now; `one-way` hands it to the owner, with each reason it cannot default.
 */
export type DefaultOutcome =
  | {
      readonly outcome: "default";
      readonly option: string;
      readonly reasons: readonly string[];
    }
  | { readonly outcome: "wait"; readonly reasons: readonly string[] }
  | { readonly outcome: "one-way"; readonly reasons: readonly string[] };

const wait = (reasons: readonly string[]): DefaultOutcome => ({
  outcome: "wait",
  reasons,
});

const oneWay = (reasons: readonly string[]): DefaultOutcome => ({
  outcome: "one-way",
  reasons,
});

/** A reply's name, as a reason reads it. */
function replyName(reply: DecisionReply): string {
  switch (reply.kind) {
    case "option":
      return `option ${reply.option}`;
    case "approve-all":
      return "approve all";
    case "free-text":
      return "free text";
    default:
      return reply.kind;
  }
}

/** The owner's replies posted since the brief, each as a reason; a comment before the brief, or one the classifier reads as nothing, is none. */
function repliesSince(input: DefaultInput): string[] {
  const posted = Date.parse(input.postedAt);
  return input.comments.flatMap((comment) => {
    if (!(Date.parse(comment.at) >= posted)) {
      return [];
    }
    const reply = classifyDecisionReply(
      comment.body,
      comment.issue,
      comment.at,
    );
    return reply === undefined
      ? []
      : [
          `the owner replied on #${comment.issue} at ${comment.at}: ${replyName(reply)}`,
        ];
  });
}

/**
 * The instant a decision becomes due: the later of its default date's start (UTC) and its posting
 * time plus the period. NaN when either time cannot be read.
 */
function dueAt(date: string, postedAt: string): number {
  return Math.max(
    Date.parse(`${date}T00:00:00.000Z`),
    Date.parse(postedAt) + DEFAULT_PERIOD_HOURS * HOUR_MS,
  );
}

/**
 * The verdicts given against the brief's current digest, and whether a verdict on this brief was
 * given against older text, so none of the current ones counts.
 */
function verdictsFor(
  input: DefaultInput,
  digest: string,
): { readonly current: string[]; readonly stale: boolean } {
  const reads = input.verdicts.map((body) => ({
    body,
    read: parseVerdict(body),
  }));
  return {
    current: reads
      .filter(({ read }) => read?.verdict.digest === digest)
      .map(({ body }) => body),
    stale: reads.some(
      ({ read }) =>
        read !== undefined &&
        read.verdict.brief === input.issue &&
        read.verdict.digest !== digest,
    ),
  };
}

/** Re-checks a due, silent two-way decision against main: the route check, and the brief unchanged since its verdict. */
function recheck(
  input: DefaultInput,
  brief: BriefResult,
  option: string,
): DefaultOutcome {
  const { current, stale } = verdictsFor(input, briefDigest(input.body));
  const route = decisionRoute(
    {
      brief,
      matched: input.matched,
      reserved: input.reserved,
      verdicts: current,
      issue: input.issue,
      author: input.author,
    },
    input.twoWayOn,
  );
  if (route.route === "two-way") {
    return { outcome: "default", option, reasons: route.reasons };
  }
  const changed =
    stale && current.length === 0
      ? ["the brief changed since its verdicts, so they no longer cover it"]
      : [];
  return oneWay([...route.reasons, ...changed]);
}

/**
 * What to do with one open decision (plan 18 Step 2). A paused decision waits; a decision the owner
 * has replied to since the brief waits; an unreadable brief, or one that names no default, is
 * one-way; a decision not yet due waits; and a due, silent decision defaults only when the
 * re-check against main passes, and is one-way with each reason when it fails.
 */
export function decideDefault(input: DefaultInput): DefaultOutcome {
  if (input.paused) {
    return wait(["the decision is paused"]);
  }
  const replies = repliesSince(input);
  if (replies.length > 0) {
    return wait(replies);
  }
  const brief = input.brief;
  if (brief === undefined) {
    return oneWay([
      "the question declares no reserved category, so it is no brief and has no default",
    ]);
  }
  if ("missing" in brief) {
    return oneWay(
      brief.missing.map(
        (missing) =>
          `the brief is unreadable: ${missing.field}, ${missing.reason}`,
      ),
    );
  }
  const onSilence = brief.brief.default;
  if (onSilence.kind === "none") {
    return oneWay([
      "the brief names no default, so it is a one-way door and never defaults",
    ]);
  }
  const due = dueAt(onSilence.date, input.postedAt);
  const now = Date.parse(input.now);
  if (Number.isNaN(due) || Number.isNaN(now)) {
    return wait(["the decision's times cannot be read, so it is not due"]);
  }
  if (now <= due) {
    return wait([`not due until ${new Date(due).toISOString()}`]);
  }
  return recheck(input, brief, onSilence.option);
}
