import type { LedgerEvent } from "../ledger/index.js";
import {
  finishDetection,
  leadTime,
  stalledPanes,
  type FinishDetection,
  type LeadTime,
  type StalledPanes,
} from "./idea-metrics.js";
import {
  sourcedIdeas,
  sourceSplit,
  type SourceSplit,
} from "./ledger-source.js";
import {
  terminalMainSession,
  type MainSessionFigures,
} from "./main-session.js";
import type { Span } from "./scope.js";

export interface TerminalFigures {
  finishDetection: FinishDetection;
  stalledPanes: StalledPanes;
  leadTime: LeadTime;
  mainSession: Pick<
    MainSessionFigures,
    "paneReadsPerFinishedPane" | "signedSendShare"
  >;
}

export interface SourceFigures {
  finishDetection: FinishDetection;
  stalledPanes: StalledPanes;
  leadTime: LeadTime;
  terminal: TerminalFigures | null;
}

function terminalReading(
  named: LedgerEvent[],
  byIdea: Map<string, LedgerEvent[]>,
  split: SourceSplit,
  window: Span,
  asOf: number,
): TerminalFigures {
  const view = split.view(named, "terminal");
  return {
    finishDetection: finishDetection(view, window),
    stalledPanes: stalledPanes(view, window, asOf),
    leadTime: leadTime(sourcedIdeas(byIdea, split, "terminal"), window),
    mainSession: terminalMainSession(),
  };
}

export function sourceFigures(
  events: LedgerEvent[],
  named: LedgerEvent[],
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
  asOf: number,
): SourceFigures {
  const split = sourceSplit(events);
  const herdr = split.view(named, "herdr");
  return {
    finishDetection: finishDetection(herdr, window),
    stalledPanes: stalledPanes(herdr, window, asOf),
    leadTime: leadTime(sourcedIdeas(byIdea, split, "herdr"), window),
    terminal: split.terminal
      ? terminalReading(named, byIdea, split, window, asOf)
      : null,
  };
}
