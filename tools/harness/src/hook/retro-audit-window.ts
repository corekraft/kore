import { UPSTREAM_RULE } from "../judge/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { factoryFigures } from "./retro-audit-factory.js";
import {
  judgedOf,
  upstreamSample,
  type Judged,
  type ReadFollowUps,
} from "./retro-upstream-sample.js";

export const JUDGE_RULES: readonly string[] = [
  "judge-charter-review",
  "judge-loop-challenge",
  UPSTREAM_RULE,
];

const noFollowUps: ReadFollowUps = () => Promise.resolve(undefined);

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
  falsePositives?: number;
  sample?: string;
}

export interface WindowOptions {
  readFollowUps?: ReadFollowUps;
  now?: number;
}

type Outcome = "heeded" | "overridden" | "unresolved";

interface Result {
  rule: string;
  number: number;
  head?: string;
  pass: boolean;
  at: number;
  order: number;
}

interface Warning {
  rule: string;
  number: number;
  at: number;
}

const JUDGE_ID = /^judge\.(audit|pass):(\d+):([^:]+):(.+)$/;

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

const sendBacksOf = (events: readonly LedgerEvent[], pr: number): number[] =>
  events
    .filter((e) => e.kind === "send-back" && e.number === pr)
    .map((e) => Date.parse(e.occurredAt));

async function judgeFigures(
  events: readonly LedgerEvent[],
  since: number,
  readPr: ReadPr,
  { readFollowUps, now }: Required<WindowOptions>,
): Promise<WindowFigures[]> {
  const results = judgeResults(events);
  const rows = new Map(JUDGE_RULES.map((rule) => [rule, empty(rule)]));
  const states = new Map<number, PrState | undefined>();
  const followUps = new Map<number, number[] | undefined>();
  const judged: Judged[] = [];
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
    if (
      warning.rule === UPSTREAM_RULE &&
      state?.state === "MERGED" &&
      state.mergedAt !== undefined
    ) {
      if (!followUps.has(warning.number)) {
        followUps.set(warning.number, await readFollowUps(warning.number));
      }
      judged.push(
        judgedOf(
          Date.parse(state.mergedAt),
          sendBacksOf(events, warning.number),
          followUps.get(warning.number),
          now,
        ),
      );
    }
  }
  Object.assign(rows.get(UPSTREAM_RULE) ?? {}, upstreamSample(judged));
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

export async function windowFigures(
  events: readonly LedgerEvent[],
  since: number,
  readPr: ReadPr,
  options: WindowOptions = {},
): Promise<WindowFigures[]> {
  const { readFollowUps = noFollowUps, now = Date.now() } = options;
  return [
    ...(await judgeFigures(events, since, readPr, { readFollowUps, now })),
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
