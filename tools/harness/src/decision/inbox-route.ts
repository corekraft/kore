// The routing part of the decision inbox (plan 18, #2262; ADR 0191): the inbox item one open shape:decision issue
// is. It parses the brief, routes it with decisionRoute, and shows a held or paused decision as one-way, since
// neither takes its default. Pure: the caller passes the issue's body, labels, comments and unblock count in.
import { ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL } from "./answer-labels.js";
import { parseBrief } from "./brief.js";
import type { InboxItem } from "./inbox-render.js";
import { matchedBy } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { decisionRoute } from "./two-way-route.js";

/** An open shape:decision issue as the inbox reads it: its routing inputs and what it unblocks. */
export interface OpenDecision {
  readonly issue: number;
  readonly title: string;
  /** The day the decision was opened, as YYYY-MM-DD. */
  readonly opened: string;
  readonly labels: readonly string[];
  readonly body: string;
  /** The bodies of the issue's comments; only verdicts on the brief's current digest count. */
  readonly comments: readonly string[];
  /** The open issues that transitively wait on this decision. */
  readonly unblocks: number;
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
  const verdicts = decision.comments.filter(
    (body) => parseVerdict(body)?.verdict.digest === digest,
  );
  const { question, recommendation } = parsed.brief;
  const routed = decisionRoute(
    {
      brief: parsed,
      matched: matchedBy(`${question}\n${recommendation}`),
      reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
      verdicts,
      issue: decision.issue,
      author: parseWriterMarker(decision.body)?.session ?? "",
    },
    twoWayOn,
  );
  if (routed.route === "advisor") {
    return undefined;
  }
  const held =
    decision.labels.includes(ONE_WAY_WAIT_LABEL) ||
    decision.labels.includes(PAUSED_DECISION_LABEL);
  const onSilence = parsed.brief.default;
  if (routed.route === "one-way" || held || onSilence.kind !== "dated") {
    return { route: "one-way", ...shown, unblocks: decision.unblocks };
  }
  return { route: "two-way", ...shown, defaultDate: onSilence.date };
}
