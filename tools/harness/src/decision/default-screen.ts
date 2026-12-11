import type { DecisionBrief } from "./brief.js";
import { moneyScreenReason, screenedText } from "./money-screen.js";
import { challengerTextOf } from "./two-way-check.js";
import type { Carried } from "./verdict-carry.js";

export interface ScreenInput {
  readonly issue: number;
  readonly author: string;
  readonly body: string;
  readonly matched: string | undefined;
  readonly reserved: readonly string[];
  readonly verdicts: readonly string[];
  readonly carried?: Carried | undefined;
  readonly moneyScreenOn?: boolean;
  readonly zeroCostOn?: boolean;
  readonly noDefaultAdvisorOn?: boolean;
  readonly doubtOn?: boolean;
}

export function screenOn(input: ScreenInput): boolean {
  return (
    input.moneyScreenOn === true ||
    input.noDefaultAdvisorOn === true ||
    input.doubtOn === true
  );
}

export function plainScreenOf(body: string, brief: DecisionBrief): string {
  return screenedText(body, brief, true);
}

export function screenedFor(
  input: ScreenInput,
  brief: { readonly brief: DecisionBrief },
  current: readonly string[],
): string {
  const screened = plainScreenOf(input.body, brief.brief);
  if (!screenOn(input)) {
    return screened;
  }
  const said = challengerTextOf({
    brief,
    matched: input.matched,
    reserved: input.reserved,
    verdicts: input.carried?.verdicts ?? current,
    issue: input.issue,
    author: input.author,
    comments: input.verdicts,
    carriedUnreadable: input.carried?.unreadable ?? [],
    ...(input.carried && { carriedFrom: input.carried.from }),
  });
  return [screened, ...said].join("\n").replace(/\s+/g, " ");
}

export function screenHold(
  input: ScreenInput,
  brief: { readonly brief: DecisionBrief },
  current: readonly string[],
): string | undefined {
  return screenOn(input)
    ? moneyScreenReason(
        screenedFor(input, brief, current),
        input.zeroCostOn === true,
      )
    : undefined;
}
