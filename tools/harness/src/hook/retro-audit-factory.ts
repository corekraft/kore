import type { LedgerEvent } from "../ledger/index.js";
import {
  factoryEventKindOf,
  factoryWindowsOf,
  type FactoryEventKind,
} from "../queue/index.js";
import type { WindowFigures } from "./retro-audit-window.js";

export const FACTORY_RULE = "factory-budget";

const TICKET = /^#?(\d+)$/;

type Outcome = "heeded" | "overridden" | "unresolved";

interface Mark {
  readonly kind: FactoryEventKind;
  readonly number: number;
  readonly index: number;
  readonly window: number;
  readonly at: number;
}

interface Group {
  readonly first: Mark;
  readonly tickets: ReadonlySet<number>;
  readonly unreadable: boolean;
  readonly at: number;
}

interface Launch {
  readonly index: number;
  readonly idea: string | undefined;
}

const isRefusal = (mark: Mark | undefined): boolean =>
  mark?.kind === "queue-refusal" || mark?.kind === "spawn-refusal";

const ticketOf = (idea: string | undefined): number | undefined => {
  const match = idea === undefined ? null : TICKET.exec(idea);
  return match === null ? undefined : Number(match[1]);
};

function marksOf(events: readonly LedgerEvent[]): Mark[] {
  const windows = factoryWindowsOf(events);
  return events.flatMap((e, index): Mark[] => {
    const kind = factoryEventKindOf(e);
    return kind === undefined || e.number === undefined
      ? []
      : [
          {
            kind,
            number: e.number,
            index,
            window: windows[index] ?? 0,
            at: Date.parse(e.occurredAt),
          },
        ];
  });
}

function launchesOf(events: readonly LedgerEvent[]): Launch[] {
  return events.flatMap((e, index): Launch[] =>
    e.kind === "session.launch" && e.role === "writer"
      ? [{ index, idea: e.idea }]
      : [],
  );
}

function groupsOf(marks: readonly Mark[]): Group[] {
  const windows = new Map<number, Mark[]>();
  for (const mark of marks) {
    if (mark.kind !== "pass") {
      windows.set(mark.window, [...(windows.get(mark.window) ?? []), mark]);
    }
  }
  return [...windows.values()].flatMap((list): Group[] => {
    const [first] = list;
    if (first === undefined) {
      return [];
    }
    return [
      {
        first,
        tickets: new Set(list.filter(isRefusal).map(({ number }) => number)),
        unreadable: list.some(({ kind }) => kind === "unreadable"),
        at: list.reduce((min, { at }) => Math.min(min, at), Infinity),
      },
    ];
  });
}

function newestBefore(
  marks: readonly Mark[],
  ticket: number,
  index: number,
): Mark | undefined {
  return marks.filter((m) => m.number === ticket && m.index < index).at(-1);
}

function overrides(
  launch: Launch,
  group: Group,
  marks: readonly Mark[],
): boolean {
  const ticket = ticketOf(launch.idea);
  return (
    ticket !== undefined &&
    group.tickets.has(ticket) &&
    isRefusal(newestBefore(marks, ticket, launch.index))
  );
}

function outcomeOf(
  group: Group,
  launches: readonly Launch[],
  marks: readonly Mark[],
): Outcome {
  if (group.unreadable) {
    return "unresolved";
  }
  const later = launches.filter((l) => l.index > group.first.index);
  if (later.some((launch) => overrides(launch, group, marks))) {
    return "overridden";
  }
  const next = later.at(0);
  if (next === undefined) {
    return "unresolved";
  }
  const ticket = ticketOf(next.idea);
  if (
    ticket === undefined ||
    group.tickets.has(ticket) ||
    group.first.kind === "spawn-refusal"
  ) {
    return "unresolved";
  }
  return newestBefore(marks, ticket, next.index)?.kind === "pass"
    ? "heeded"
    : "unresolved";
}

export function factoryFigures(
  events: readonly LedgerEvent[],
  since: number,
): WindowFigures {
  const row: WindowFigures = {
    rule: FACTORY_RULE,
    warnings: 0,
    heeded: 0,
    overridden: 0,
    unresolved: 0,
  };
  const marks = marksOf(events);
  const launches = launchesOf(events);
  for (const group of groupsOf(marks).filter((g) => g.at >= since)) {
    row.warnings += 1;
    row[outcomeOf(group, launches, marks)] += 1;
  }
  return row;
}
