export type FlowState = "running" | "done" | "blocked" | "closed";

export interface FlowPane {
  name: string;
  state: FlowState;
}

export interface Decision {
  ord: number;
  retry: boolean;
  pane: FlowPane;
}

export interface ReadRound {
  ord: number;
  readers: FlowPane[];
}

export interface Flow {
  decisions: Decision[];
  rounds: ReadRound[];
  readRounds: number;
  refusals: number;
  nextOrd: number;
}

export const judgmentName = (idea: string, ord: number): string =>
  `idea-${idea}-judgment-r${ord}`;

export const retryName = (idea: string, ord: number): string =>
  `idea-${idea}-retry-r${ord}`;

export const readerName = (idea: string, ord: number, q: number): string =>
  `idea-${idea}-read-r${ord}-q${q}`;

export const isFinished = (pane: FlowPane): boolean =>
  pane.state === "done" || pane.state === "blocked";

export const isOpen = (pane: FlowPane): boolean => pane.state !== "closed";

const DECISION = /^(judgment|retry)-r(\d+)$/;
const READER = /^read-r(\d+)-q\d+$/;

export function flowOf(idea: string, panes: readonly FlowPane[]): Flow {
  const prefix = `idea-${idea}-`;
  const decisions: Decision[] = [];
  const readers = new Map<number, FlowPane[]>();
  for (const pane of panes) {
    if (!pane.name.startsWith(prefix)) {
      continue;
    }
    const rest = pane.name.slice(prefix.length);
    const decision = DECISION.exec(rest);
    const reader = READER.exec(rest);
    if (decision?.[1] !== undefined && decision[2] !== undefined) {
      decisions.push({
        ord: Number(decision[2]),
        retry: decision[1] === "retry",
        pane,
      });
    } else if (reader?.[1] !== undefined) {
      const ord = Number(reader[1]);
      readers.set(ord, [...(readers.get(ord) ?? []), pane]);
    }
  }
  decisions.sort((a, b) => a.ord - b.ord);
  const rounds: ReadRound[] = [...readers.keys()]
    .sort((a, b) => a - b)
    .map((ord) => ({
      ord,
      readers: [...(readers.get(ord) ?? [])].sort((a, b) =>
        a.name.localeCompare(b.name, "en", { numeric: true }),
      ),
    }));
  const top = decisions.at(-1)?.ord ?? 0;
  return {
    decisions,
    rounds,
    readRounds: rounds.length,
    refusals: decisions.filter((d) => d.retry).length,
    nextOrd: top + 1,
  };
}
