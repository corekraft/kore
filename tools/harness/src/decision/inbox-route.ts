import {
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  PAUSED_LABEL,
} from "./answer-labels.js";
import { parseBrief, type DecisionBrief } from "./brief.js";
import type { Counter, InboxItem } from "./inbox-render.js";
import { matchedText } from "./matched-text.js";
import { matchedBy } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import {
  decisionRoute,
  type Carried,
  type DoubtGate,
  type NoDefaultGate,
} from "./two-way-route.js";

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

function heldByOwner(decision: OpenDecision): boolean {
  return (
    decision.labels.includes(ONE_WAY_WAIT_LABEL) ||
    decision.labels.includes(PAUSED_DECISION_LABEL) ||
    decision.labels.includes(PAUSED_LABEL)
  );
}

function noDefaultGateOf(
  decision: OpenDecision,
  brief: { readonly brief: DecisionBrief },
  on: boolean | undefined,
): NoDefaultGate | undefined {
  return on === true && !heldByOwner(decision)
    ? { on: true, text: matchedText(decision.body, brief.brief, true) }
    : undefined;
}

function doubtGateOf(
  decision: OpenDecision,
  brief: { readonly brief: DecisionBrief },
  on: boolean | undefined,
): DoubtGate | undefined {
  return on === true && !heldByOwner(decision)
    ? { on: true, text: matchedText(decision.body, brief.brief, true) }
    : undefined;
}

function gatesOf(
  decision: OpenDecision,
  brief: { readonly brief: DecisionBrief },
  noDefaultAdvisorOn: boolean | undefined,
  doubtToAdvisorOn: boolean | undefined,
): [NoDefaultGate | undefined, DoubtGate] | [NoDefaultGate] | [] {
  const noDefault = noDefaultGateOf(decision, brief, noDefaultAdvisorOn);
  const doubt = doubtGateOf(decision, brief, doubtToAdvisorOn);
  if (doubt !== undefined) {
    return [noDefault, doubt];
  }
  return noDefault === undefined ? [] : [noDefault];
}

export type RouteFlags = [
  charterOn?: boolean,
  unreadableOn?: boolean,
  noDefaultAdvisorOn?: boolean,
  doubtToAdvisorOn?: boolean,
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
      matched: matchedBy(
        matchedText(decision.body, parsed.brief, charterOn),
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
    ...gatesOf(decision, parsed, noDefaultAdvisorOn, doubtToAdvisorOn),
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
