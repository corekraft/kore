import { parseBrief } from "./brief.js";
import type { Counter, InboxItem } from "./inbox-render.js";
import { gatesOf, heldByOwner } from "./inbox-route-gates.js";
import { matchedParts } from "./matched-text.js";
import { matchedByParts } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { decisionRoute, type Carried } from "./two-way-route.js";

export interface CommentRef {
  readonly body: string;
  readonly at: string;
  readonly url: string;
}

export interface OpenDecision {
  readonly issue: number;
  readonly title: string;
  readonly opened: string;
  readonly labels: readonly string[];
  readonly body: string;
  readonly comments: readonly CommentRef[];
  readonly unblocks: number;
  readonly carried?: Carried | undefined;
}

interface Current {
  readonly comment: CommentRef;
  readonly counterArgument: string;
  readonly outsideProduct: boolean;
}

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

function currentOf(decision: OpenDecision, digest: string): Current[] {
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
  return current;
}

function unreadableInputOf(decision: OpenDecision, unreadableOn: boolean) {
  return unreadableOn
    ? {
        unreadableOn,
        comments: decision.comments.map((comment) => comment.body),
        carriedUnreadable: decision.carried?.unreadable ?? [],
      }
    : {};
}

export type RouteFlags = [
  charterOn?: boolean,
  unreadableOn?: boolean,
  noDefaultAdvisorOn?: boolean,
  doubtToAdvisorOn?: boolean,
  moneyOnlyOn?: boolean,
];

export function inboxItemOf(
  decision: OpenDecision,
  twoWayOn: boolean,
  ...flags: RouteFlags
): InboxItem | undefined {
  const [
    charterOn = false,
    unreadableOn = false,
    noDefaultAdvisorOn,
    doubtToAdvisorOn,
    moneyOnlyOn,
  ] = flags;
  const parsed = parseBrief(decision.body);
  const shown = {
    issue: decision.issue,
    title: decision.title,
    opened: decision.opened,
  };
  if ("missing" in parsed) {
    return { route: "incomplete", ...shown, missing: parsed.missing };
  }
  const current = currentOf(decision, briefDigest(decision.body));
  const routed = decisionRoute(
    {
      brief: parsed,
      matched: matchedByParts(
        matchedParts(decision.body, parsed.brief, charterOn),
        charterOn,
      ),
      reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
      verdicts:
        decision.carried?.verdicts ??
        current.map((entry) => entry.comment.body),
      issue: decision.issue,
      author: parseWriterMarker(decision.body)?.session ?? "",
      ...(charterOn ? { charterOn } : {}),
      ...unreadableInputOf(decision, unreadableOn),
      ...(decision.carried && { carriedFrom: decision.carried.from }),
    },
    twoWayOn,
    ...gatesOf(decision, parsed, {
      "decision-no-default-advisor": noDefaultAdvisorOn,
      "decision-doubt-to-advisor": doubtToAdvisorOn,
      "decision-keep-money-only": moneyOnlyOn && charterOn,
    }),
  );
  if (routed.route === "advisor") {
    return undefined;
  }
  const counter = counterOf(current);
  const held = heldByOwner(decision);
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
