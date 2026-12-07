import type { BriefResult, DecisionBrief } from "./brief.js";
import { repliesSince } from "./default-replies.js";
import { screenedFor, screenHold, screenOn } from "./default-screen.js";
import { matchedText } from "./matched-text.js";
import { briefDigest, parseVerdict } from "./markers.js";
import {
  advisorTakesNoDefault,
  NO_DEFAULT_ADVISOR_REASON,
} from "./no-default-advisor.js";
import { decisionRoute, type DoubtGate } from "./two-way-route.js";
import type { Carried } from "./verdict-carry.js";

const ONE_WAY_WAIT_TAKES_NO_DEFAULT =
  "the brief is labelled decision:one-way-wait, so it takes no default";

export const DEFAULT_PERIOD_HOURS = 24;

const HOUR_MS = 60 * 60 * 1000;

export interface OwnerComment {
  readonly body: string;
  readonly at: string;
  readonly issue: number;
}

export interface DefaultInput {
  readonly issue: number;
  readonly now: string;
  readonly postedAt: string;
  readonly body: string;
  readonly brief: BriefResult | undefined;
  readonly paused: boolean;
  readonly comments: readonly OwnerComment[];
  readonly matched: string | undefined;
  readonly reserved: readonly string[];
  readonly verdicts: readonly string[];
  readonly author: string;
  readonly twoWayOn: boolean;
  readonly charterOn?: boolean;
  readonly unreadableOn?: boolean;
  readonly noDefaultAdvisorOn?: boolean;
  readonly doubtOn?: boolean;
  readonly moneyScreenOn?: boolean;
  readonly oneWayWait?: boolean;
  readonly carried?: Carried | undefined;
}

export type DefaultOutcome =
  | {
      readonly outcome: "default";
      readonly option: string;
      readonly reasons: readonly string[];
    }
  | { readonly outcome: "wait"; readonly reasons: readonly string[] }
  | { readonly outcome: "advisor"; readonly reasons: readonly string[] }
  | {
      readonly outcome: "advisor-challenger";
      readonly reasons: readonly string[];
      readonly avoidModels: readonly string[];
    }
  | {
      readonly outcome: "one-way";
      readonly reasons: readonly string[];
      readonly unlabelled?: true;
      readonly money?: true;
    };

const wait = (reasons: readonly string[]): DefaultOutcome => ({
  outcome: "wait",
  reasons,
});

const oneWay = (
  reasons: readonly string[],
  unlabelled = false,
  money = false,
): DefaultOutcome => ({
  outcome: "one-way",
  reasons,
  ...(unlabelled ? { unlabelled: true as const } : {}),
  ...(money ? { money: true as const } : {}),
});

function dueAt(date: string, postedAt: string): number {
  return Math.max(
    Date.parse(`${date}T00:00:00.000Z`),
    Date.parse(postedAt) + DEFAULT_PERIOD_HOURS * HOUR_MS,
  );
}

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

function routeNow(
  input: DefaultInput,
  brief: BriefResult,
  unreadableOn = input.unreadableOn === true,
  doubt?: DoubtGate,
) {
  const { current, stale } = verdictsFor(input, briefDigest(input.body));
  const route = decisionRoute(
    {
      brief,
      matched: input.matched,
      reserved: input.reserved,
      verdicts: input.carried?.verdicts ?? current,
      issue: input.issue,
      author: input.author,
      ...(input.charterOn === true ? { charterOn: true } : {}),
      ...(unreadableOn
        ? {
            unreadableOn: true,
            comments: input.verdicts,
            carriedUnreadable: input.carried?.unreadable ?? [],
          }
        : {}),
      ...(input.carried && { carriedFrom: input.carried.from }),
    },
    input.twoWayOn,
    ...(doubt === undefined ? [] : [undefined, doubt]),
  );
  return { route, current, stale };
}

function labelledWait(
  input: DefaultInput,
  brief: { readonly brief: DecisionBrief },
): DefaultOutcome | undefined {
  return screenOn(input) &&
    input.oneWayWait === true &&
    brief.brief.default.kind === "dated"
    ? wait([ONE_WAY_WAIT_TAKES_NO_DEFAULT])
    : undefined;
}

function doubtChallenger(
  input: DefaultInput,
  brief: { readonly brief: DecisionBrief },
): DefaultOutcome | undefined {
  if (input.doubtOn !== true || input.oneWayWait === true) {
    return undefined;
  }
  const gate = {
    on: true,
    text: matchedText(input.body, brief.brief, true),
    screened: screenedFor(input, brief, currentOf(input)),
  };
  const { route } = routeNow(input, brief, undefined, gate);
  return route.challenger === undefined
    ? undefined
    : {
        outcome: "advisor-challenger",
        reasons: route.reasons,
        avoidModels: route.challenger.avoidModels,
      };
}

function moneyHold(
  input: DefaultInput,
  brief: BriefResult,
): string | undefined {
  if (
    (input.noDefaultAdvisorOn !== true && input.doubtOn !== true) ||
    "missing" in brief
  ) {
    return undefined;
  }
  return screenHold(input, brief, currentOf(input));
}

function currentOf(input: DefaultInput): string[] {
  return verdictsFor(input, briefDigest(input.body)).current;
}

function recheck(
  input: DefaultInput,
  brief: { readonly brief: DecisionBrief },
  option: string,
): DefaultOutcome {
  const { route, current, stale } = routeNow(input, brief);
  const money =
    route.route === "one-way" ? undefined : screenHold(input, brief, current);
  if (money !== undefined) {
    return oneWay([money], false, true);
  }
  if (
    route.route === "two-way" ||
    (input.charterOn === true && route.route === "advisor")
  ) {
    return { outcome: "default", option, reasons: route.reasons };
  }
  const changed =
    !inheritsRound(input) && stale && current.length === 0
      ? ["the brief changed since its verdicts, so they no longer cover it"]
      : [];
  return oneWay([...route.reasons, ...changed], doubtAlone(input, brief));
}

function inheritsRound(input: DefaultInput): boolean {
  return (
    input.carried !== undefined &&
    !(
      input.carried.from === input.issue &&
      input.carried.unreadable !== undefined
    )
  );
}

function doubtAlone(input: DefaultInput, brief: BriefResult): boolean {
  return (
    input.unreadableOn === true &&
    routeNow(input, brief, false).route.route !== "one-way"
  );
}

function noDefault(
  input: DefaultInput,
  brief: { readonly brief: DecisionBrief },
): DefaultOutcome {
  if (
    advisorTakesNoDefault({
      on: input.noDefaultAdvisorOn === true && input.oneWayWait !== true,
      category: brief.brief.category,
      noDefault: true,
      text: matchedText(input.body, brief.brief, true),
      screened: screenedFor(input, brief, currentOf(input)),
    })
  ) {
    return { outcome: "advisor", reasons: [NO_DEFAULT_ADVISOR_REASON] };
  }
  const hold = moneyHold(input, brief);
  if (hold !== undefined) {
    return oneWay([hold], false, true);
  }
  if (input.charterOn === true) {
    const { route } = routeNow(input, brief);
    if (route.route === "advisor") {
      return wait([
        "the brief touches no hard limit, so the advisor decides it",
      ]);
    }
    if (doubtAlone(input, brief)) {
      return oneWay(route.reasons, true);
    }
  }
  return oneWay([
    "the brief names no default, so it is a one-way door and never defaults",
  ]);
}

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
  const held = labelledWait(input, brief) ?? doubtChallenger(input, brief);
  if (held !== undefined) {
    return held;
  }
  const onSilence = brief.brief.default;
  if (onSilence.kind === "none") {
    return noDefault(input, brief);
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
