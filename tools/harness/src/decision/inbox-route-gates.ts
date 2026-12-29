import {
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  PAUSED_LABEL,
} from "./answer-labels.js";
import type { DecisionBrief } from "./brief.js";
import { matchedParts } from "./matched-text.js";
import { screenedText } from "./money-screen.js";
import type { DoubtGate, NoDefaultGate } from "./two-way-route.js";

export interface GateSubject {
  readonly body: string;
  readonly labels: readonly string[];
}

export function heldByOwner(decision: GateSubject): boolean {
  return (
    decision.labels.includes(ONE_WAY_WAIT_LABEL) ||
    decision.labels.includes(PAUSED_DECISION_LABEL) ||
    decision.labels.includes(PAUSED_LABEL)
  );
}

export interface AdvisorFlags {
  readonly "decision-no-default-advisor"?: boolean | undefined;
  readonly "decision-doubt-to-advisor"?: boolean | undefined;
  readonly "decision-keep-money-only"?: boolean | undefined;
}

function noDefaultGateOf(
  decision: GateSubject,
  brief: { readonly brief: DecisionBrief },
  on: boolean | undefined,
  readAllOptions: boolean,
  moneyOnly: boolean,
): NoDefaultGate | undefined {
  return on === true
    ? {
        on: !heldByOwner(decision),
        parts: matchedParts(decision.body, brief.brief, true),
        screened: screenedText(decision.body, brief.brief, readAllOptions),
        ...(moneyOnly ? { moneyOnly } : {}),
      }
    : undefined;
}

function doubtGateOf(
  decision: GateSubject,
  brief: { readonly brief: DecisionBrief },
  on: boolean | undefined,
  readAllOptions: boolean,
  moneyOnly: boolean,
): DoubtGate | undefined {
  return on === true
    ? {
        on: !heldByOwner(decision),
        parts: matchedParts(decision.body, brief.brief, true),
        screened: screenedText(decision.body, brief.brief, readAllOptions),
        ...(moneyOnly ? { moneyOnly } : {}),
      }
    : undefined;
}

export function gatesOf(
  decision: GateSubject,
  brief: { readonly brief: DecisionBrief },
  flags: AdvisorFlags,
): [NoDefaultGate | undefined, DoubtGate] | [NoDefaultGate] | [] {
  const readAllOptions =
    flags["decision-no-default-advisor"] === true ||
    flags["decision-doubt-to-advisor"] === true;
  const moneyOnly = flags["decision-keep-money-only"] === true;
  const noDefault = noDefaultGateOf(
    decision,
    brief,
    flags["decision-no-default-advisor"],
    readAllOptions,
    moneyOnly,
  );
  const doubt = doubtGateOf(
    decision,
    brief,
    flags["decision-doubt-to-advisor"],
    readAllOptions,
    moneyOnly,
  );
  if (doubt !== undefined) {
    return [noDefault, doubt];
  }
  return noDefault === undefined ? [] : [noDefault];
}
