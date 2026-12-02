import type { LedgerEvent } from "../ledger/index.js";

export type FlowSource = "herdr" | "terminal";

export interface SourceSplit {
  terminal: boolean;
  of(event: LedgerEvent): FlowSource | undefined;
  view(events: readonly LedgerEvent[], source: FlowSource): LedgerEvent[];
}

export function sourceSplit(events: readonly LedgerEvent[]): SourceSplit {
  const terminalPanes = new Set<string>();
  const terminalSessions = new Set<string>();
  let terminal = false;
  for (const event of events) {
    if (event.source !== "terminal") {
      continue;
    }
    terminal = true;
    if (event.pane !== undefined) {
      terminalPanes.add(event.pane);
    }
    if (event.session !== undefined) {
      terminalSessions.add(event.session);
    }
  }
  for (const event of events) {
    if (
      event.session !== undefined &&
      event.pane !== undefined &&
      terminalPanes.has(event.pane)
    ) {
      terminalSessions.add(event.session);
    }
  }
  const of = (event: LedgerEvent): FlowSource | undefined => {
    if (event.pane !== undefined) {
      return terminalPanes.has(event.pane) ? "terminal" : "herdr";
    }
    if (event.session !== undefined) {
      return terminalSessions.has(event.session) ? "terminal" : "herdr";
    }
    return undefined;
  };
  return {
    terminal,
    of,
    view: (list, source) =>
      list.filter((event) => {
        const origin = of(event);
        return origin === undefined || origin === source;
      }),
  };
}

export function sourcedIdeas<T extends readonly LedgerEvent[]>(
  byIdea: ReadonlyMap<string, T>,
  split: SourceSplit,
  source: FlowSource,
): Map<string, T> {
  return new Map(
    [...byIdea].filter(([, own]) => ideaSource(own, split) === source),
  );
}

export function ideaSource(
  own: readonly LedgerEvent[],
  split: SourceSplit,
): FlowSource {
  let first: { at: number; source: FlowSource } | undefined;
  for (const event of own) {
    const source = split.of(event);
    if (source === undefined) {
      continue;
    }
    const at = Date.parse(event.occurredAt);
    if (first === undefined || at < first.at) {
      first = { at, source };
    }
  }
  return first?.source ?? "herdr";
}
