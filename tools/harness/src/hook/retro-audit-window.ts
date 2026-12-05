import type { LedgerEvent } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";

export const JUDGE_RULES: readonly string[] = [
  "judge-charter-review",
  "judge-loop-challenge",
];
export const FACTORY_RULE = "factory-budget";
const UNREADABLE_PREFIX = "factory-budget-unreadable:";

const isUnreadable = (id: string | undefined): boolean =>
  id !== undefined && id.startsWith(UNREADABLE_PREFIX);

export interface PrState {
  state: string;
  mergedAt?: string;
  headRefOid?: string;
}

export type ReadPr = (pr: number) => Promise<PrState | undefined>;

export interface WindowFigures {
  rule: string;
  warnings: number;
  heeded: number;
  overridden: number;
  unresolved: number;
}

type Outcome = "heeded" | "overridden" | "unresolved";

interface Result {
  rule: string;
  number: number;
  head?: string;
  pass: boolean;
  unreadable?: boolean;
  at: number;
  order: number;
}

interface Warning {
  rule: string;
  number: number;
  at: number;
  unreadable?: boolean;
}

interface Launch {
  at: number;
  idea: string | undefined;
}

const JUDGE_ID = /^judge\.(audit|pass):(\d+):([^:]+):(.+)$/;
const TICKET = /^#?(\d+)$/;

const empty = (rule: string): WindowFigures => ({
  rule,
  warnings: 0,
  heeded: 0,
  overridden: 0,
  unresolved: 0,
});

const byTime = (
  a: { at: number; order: number },
  b: { at: number; order: number },
) => a.at - b.at || a.order - b.order;

function judgeResults(events: readonly LedgerEvent[]): Result[] {
  return events.flatMap((e, order): Result[] => {
    const match = JUDGE_ID.exec(e.id);
    if (
      (e.kind !== "guard.audit" && e.kind !== "guard.pass") ||
      match === null ||
      e.label !== match[4]
    ) {
      return [];
    }
    return [
      {
        rule: match[4] ?? "",
        number: Number(match[2]),
        head: match[3] ?? "",
        pass: match[1] === "pass",
        at: Date.parse(e.occurredAt),
        order,
      },
    ];
  });
}

function judgeWarnings(
  events: readonly LedgerEvent[],
  since: number,
): Warning[] {
  const first = new Map<string, Warning>();
  for (const e of events) {
    const match = JUDGE_ID.exec(e.id);
    if (
      e.kind !== "guard.audit" ||
      match === null ||
      match[1] !== "audit" ||
      e.label !== match[4]
    ) {
      continue;
    }
    const key = `${match[4]}:${match[2]}`;
    const at = Date.parse(e.occurredAt);
    const seen = first.get(key);
    if (seen === undefined || at < seen.at) {
      first.set(key, { rule: match[4] ?? "", number: Number(match[2]), at });
    }
  }
  return [...first.values()].filter((w) => w.at >= since);
}

async function judgeFigures(
  events: readonly LedgerEvent[],
  since: number,
  readPr: ReadPr,
): Promise<WindowFigures[]> {
  const results = judgeResults(events);
  const rows = new Map(JUDGE_RULES.map((rule) => [rule, empty(rule)]));
  const states = new Map<number, PrState | undefined>();
  for (const warning of judgeWarnings(events, since)) {
    const row = rows.get(warning.rule);
    if (row === undefined) {
      continue;
    }
    row.warnings += 1;
    if (!states.has(warning.number)) {
      states.set(warning.number, await readPr(warning.number));
    }
    const state = states.get(warning.number);
    row[judgeOutcome(warning, results, state)] += 1;
  }
  return [...rows.values()];
}

function judgeOutcome(
  warning: Warning,
  results: readonly Result[],
  state: PrState | undefined,
): Outcome {
  if (
    state?.state !== "MERGED" ||
    state.mergedAt === undefined ||
    state.headRefOid === undefined
  ) {
    return "unresolved";
  }
  const mergedAt = Date.parse(state.mergedAt);
  const newest = results
    .filter(
      (r) =>
        r.rule === warning.rule &&
        r.number === warning.number &&
        r.at < mergedAt,
    )
    .sort(byTime)
    .at(-1);
  return newest?.pass === true && newest.head === state.headRefOid
    ? "heeded"
    : "overridden";
}

function factoryResults(events: readonly LedgerEvent[]): Result[] {
  return events.flatMap((e, order): Result[] =>
    (e.kind === "guard.audit" || e.kind === "guard.pass") &&
    e.label === FACTORY_RULE &&
    e.number !== undefined
      ? [
          {
            rule: FACTORY_RULE,
            number: e.number,
            pass: e.kind === "guard.pass",
            unreadable: isUnreadable(e.id),
            at: Date.parse(e.occurredAt),
            order,
          },
        ]
      : [],
  );
}

function writerLaunches(events: readonly LedgerEvent[]): Launch[] {
  return events
    .map((e, order) => ({ e, order }))
    .filter(({ e }) => e.kind === "session.launch" && e.role === "writer")
    .map(({ e, order }) => ({
      at: Date.parse(e.occurredAt),
      idea: e.idea,
      order,
    }))
    .sort(byTime);
}

function factoryOutcome(
  warning: Warning,
  launches: readonly Launch[],
  results: readonly Result[],
): Outcome {
  if (warning.unreadable === true) {
    return "unresolved";
  }
  for (const launch of launches.filter((l) => l.at > warning.at)) {
    const ticket = ticketOf(launch.idea);
    if (ticket === undefined) {
      return "unresolved";
    }
    const newest = results
      .filter((r) => r.number === ticket && r.at < launch.at)
      .sort(byTime)
      .at(-1);
    if (newest === undefined || newest.unreadable === true) {
      return "unresolved";
    }
    if (newest.pass) {
      return "heeded";
    }
    return ticket === warning.number ? "overridden" : "unresolved";
  }
  return "unresolved";
}

const ticketOf = (idea: string | undefined): number | undefined => {
  const match = idea === undefined ? null : TICKET.exec(idea);
  return match === null ? undefined : Number(match[1]);
};

function factoryFigures(
  events: readonly LedgerEvent[],
  since: number,
): WindowFigures {
  const row = empty(FACTORY_RULE);
  const launches = writerLaunches(events);
  const results = factoryResults(events);
  const first = new Map<string, Warning>();
  for (const e of events) {
    if (
      e.kind !== "guard.audit" ||
      e.label !== FACTORY_RULE ||
      e.number === undefined ||
      e.id === undefined
    ) {
      continue;
    }
    const at = Date.parse(e.occurredAt);
    const seen = first.get(e.id);
    if (seen === undefined || at < seen.at) {
      first.set(e.id, {
        rule: FACTORY_RULE,
        number: e.number,
        at,
        unreadable: isUnreadable(e.id),
      });
    }
  }
  for (const warning of [...first.values()].filter((w) => w.at >= since)) {
    row.warnings += 1;
    row[factoryOutcome(warning, launches, results)] += 1;
  }
  return row;
}

export async function windowFigures(
  events: readonly LedgerEvent[],
  since: number,
  readPr: ReadPr,
): Promise<WindowFigures[]> {
  return [
    ...(await judgeFigures(events, since, readPr)),
    factoryFigures(events, since),
  ];
}

function parsePrState(stdout: string): PrState | undefined {
  let view: Record<string, unknown>;
  try {
    view = JSON.parse(stdout) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
  if (typeof view["state"] !== "string") {
    return undefined;
  }
  return {
    state: view["state"],
    ...(typeof view["mergedAt"] === "string"
      ? { mergedAt: view["mergedAt"] }
      : {}),
    ...(typeof view["headRefOid"] === "string"
      ? { headRefOid: view["headRefOid"] }
      : {}),
  };
}

export function ghPrReader(
  runner: Runner,
  cwd: string,
  note: (line: string) => void,
): ReadPr {
  return async (pr) => {
    const done = await runner.run(
      "gh",
      ["pr", "view", String(pr), "--json", "state,mergedAt,headRefOid"],
      { cwd },
    );
    const state = done.code === 0 ? parsePrState(done.stdout) : undefined;
    if (state === undefined) {
      note(
        `gh pr view ${pr} gave no pull request state (${done.code === 0 ? "unreadable output" : done.stderr.trim()}); its warning counts as unresolved, never heeded. Check gh auth status and the PR number, then rerun the scan.`,
      );
    }
    return state;
  };
}
