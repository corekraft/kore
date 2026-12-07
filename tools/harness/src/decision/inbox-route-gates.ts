import {
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  PAUSED_LABEL,
} from "./answer-labels.js";
import type { DecisionBrief } from "./brief.js";
import { matchedText } from "./matched-text.js";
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

function noDefaultGateOf(
  decision: GateSubject,
  brief: { readonly brief: DecisionBrief },
  on: boolean | undefined,
): NoDefaultGate | undefined {
  return on === true && !heldByOwner(decision)
    ? {
        on: true,
        text: matchedText(decision.body, brief.brief, true),
        screened: screenedText(decision.body, brief.brief),
      }
    : undefined;
}

function doubtGateOf(
  decision: GateSubject,
  brief: { readonly brief: DecisionBrief },
  on: boolean | undefined,
): DoubtGate | undefined {
  return on === true && !heldByOwner(decision)
    ? {
        on: true,
        text: matchedText(decision.body, brief.brief, true),
        screened: screenedText(decision.body, brief.brief),
      }
    : undefined;
}

export function gatesOf(
  decision: GateSubject,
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
