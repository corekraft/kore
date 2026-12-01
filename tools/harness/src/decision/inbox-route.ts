// The routing part of the decision inbox (plan 18, #2262; ADR 0191): the inbox item one open shape:decision issue
// is. It parses the brief, routes it with decisionRoute, and shows a held or paused decision as one-way, since
// neither takes its default. It also picks the row's counter-argument: the newest verdict on the brief's current
// digest (#2636). Pure: the caller passes the issue's body, labels, comments and unblock count in.
import { ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL } from "./answer-labels.js";
import { parseBrief } from "./brief.js";
import type { Counter, InboxItem } from "./inbox-render.js";
import { matchedBy } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { decisionRoute } from "./two-way-route.js";

/** A comment on an open decision: its body, when GitHub created it, and the URL the inbox links to it by. */
export interface CommentRef {
  readonly body: string;
  /** The creation time as GitHub gives it, an ISO 8601 time. */
  readonly at: string;
  /** The comment's URL, or the issue's URL when gh gives the comment none. */
  readonly url: string;
}

/** An open shape:decision issue as the inbox reads it: its routing inputs and what it unblocks. */
export interface OpenDecision {
  readonly issue: number;
  readonly title: string;
  /** The day the decision was opened, as YYYY-MM-DD. */
  readonly opened: string;
  readonly labels: readonly string[];
  readonly body: string;
  /** The issue's comments; only verdicts on the brief's current digest count. */
  readonly comments: readonly CommentRef[];
  /** The open issues that transitively wait on this decision. */
  readonly unblocks: number;
}

/** A verdict on the brief's current digest, with the comment that carries it. */
interface Current {
  readonly comment: CommentRef;
  readonly counterArgument: string;
  readonly outsideProduct: boolean;
}

/**
 * The strongest counter-argument on the current digest: the newest verdict's (by creation time; the later comment
 * wins a tie), or none when no verdict on the digest exists.
 */
function counterOf(current: readonly Current[]): Counter {
  let newest: Current | undefined;
  for (const entry of current) {
    if (newest === undefined || entry.comment.at >= newest.comment.at) {
      newest = entry;
    }
  }
  if (newest === undefined) {
    return { kind: "none" };
  }
  return {
    kind: "verdict",
    counterArgument: newest.counterArgument,
    outsideProduct: newest.outsideProduct,
    url: newest.comment.url,
  };
}

/**
 * The inbox item one open decision is, or undefined for a question the advisor decides, which is never the
 * owner's. An unreadable brief is incomplete, with each missing field. A held (decision:one-way-wait) or paused
 * (decision:paused) decision is one-way, since it never takes its default. A two-way door with no dated default
 * has no date to show, so it is one-way too.
 */
export function inboxItemOf(
  decision: OpenDecision,
  twoWayOn: boolean,
): InboxItem | undefined {
  const parsed = parseBrief(decision.body);
  const shown = {
    issue: decision.issue,
    title: decision.title,
    opened: decision.opened,
  };
  if ("missing" in parsed) {
    return { route: "incomplete", ...shown, missing: parsed.missing };
  }
  const digest = briefDigest(decision.body);
  const current: Current[] = [];
  for (const comment of decision.comments) {
    const parsedVerdict = parseVerdict(comment.body);
    if (parsedVerdict?.verdict.digest === digest) {
      current.push({
        comment,
        counterArgument: parsedVerdict.verdict.counterArgument,
        outsideProduct: parsedVerdict.verdict.outsideProduct,
      });
    }
  }
  const { question, recommendation } = parsed.brief;
  const routed = decisionRoute(
    {
      brief: parsed,
      matched: matchedBy(`${question}\n${recommendation}`),
      reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
      verdicts: current.map((entry) => entry.comment.body),
      issue: decision.issue,
      author: parseWriterMarker(decision.body)?.session ?? "",
    },
    twoWayOn,
  );
  if (routed.route === "advisor") {
    return undefined;
  }
  const counter = counterOf(current);
  const held =
    decision.labels.includes(ONE_WAY_WAIT_LABEL) ||
    decision.labels.includes(PAUSED_DECISION_LABEL);
  const onSilence = parsed.brief.default;
  if (routed.route === "one-way" || held || onSilence.kind !== "dated") {
    return {
      route: "one-way",
      ...shown,
      unblocks: decision.unblocks,
      counter,
    };
  }
  return { route: "two-way", ...shown, defaultDate: onSilence.date, counter };
}
