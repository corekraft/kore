import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./scope.js";
import { ideaRowsIn } from "./cost-waiting-ideas.js";
import { writingIn } from "./cost-waiting-writing.js";
import type {
  CostWaitingOptions,
  IdeaFigure,
  Writing,
} from "./cost-waiting-types.js";

export function ideasWithWritingIn(
  events: LedgerEvent[],
  window: Span,
  options: CostWaitingOptions,
): { ideas: IdeaFigure[]; writing: Writing } {
  const { byIdea, figure } = writingIn(events, window, options);
  return {
    ideas: ideaRowsIn(events, window, options, byIdea),
    writing: figure,
  };
}
