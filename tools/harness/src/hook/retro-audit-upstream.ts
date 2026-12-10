import { UPSTREAM_RULE } from "../judge/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { JUDGE_ID } from "./retro-audit-judge-id.js";
import type { ReadPr, WindowFigures } from "./retro-audit-window.js";

export const SAMPLE_PRS = 10;
export const SAMPLE_DAYS = 14;
const DAY = 86_400_000;
const FIX_OR_REVERT = /^(fix|revert)\b/i;

export interface FollowUp {
  mergedAt: string;
  title: string;
  body: string;
}

export type ReadFollowUps = (pr: number) => Promise<FollowUp[] | undefined>;

export interface UpstreamPorts {
  readPr: ReadPr;
  readFollowUps: ReadFollowUps;
  now: number;
}

export type UpstreamSample =
  "too few" | "unreadable" | "false positive" | "ready";

export interface UpstreamFigures extends WindowFigures {
  falsePositives: number;
  sample: UpstreamSample;
}

type Verdict = "clean" | "false positive" | "pending" | "unreadable";

function wouldPassNumbers(
  events: readonly LedgerEvent[],
  since: number,
): number[] {
  const numbers = new Set<number>();
  for (const e of events) {
    const match = JUDGE_ID.exec(e.id);
    if (
      (e.kind !== "guard.audit" && e.kind !== "guard.pass") ||
      match === null ||
      e.label !== UPSTREAM_RULE ||
      match[4] !== UPSTREAM_RULE ||
      Date.parse(e.occurredAt) < since
    ) {
      continue;
    }
    numbers.add(Number(match[2]));
  }
  return [...numbers];
}

const inSpan = (at: number, start: number, end: number): boolean =>
  at > start && at <= end;

const NUMBER_REFERENCE = /#(\d+)/g;

const namesPr = (follow: FollowUp, pr: number): boolean =>
  [...`${follow.title} ${follow.body}`.matchAll(NUMBER_REFERENCE)].some(
    (match) => Number(match[1]) === pr,
  );

async function verdictOf(
  pr: number,
  events: readonly LedgerEvent[],
  ports: UpstreamPorts,
): Promise<Verdict> {
  const state = await ports.readPr(pr);
  if (state === undefined) {
    return "unreadable";
  }
  if (state.state !== "MERGED") {
    return "pending";
  }
  if (state.mergedAt === undefined) {
    return "unreadable";
  }
  const mergedAt = Date.parse(state.mergedAt);
  const end = mergedAt + SAMPLE_DAYS * DAY;
  const followUps = await ports.readFollowUps(pr);
  if (followUps === undefined) {
    return "unreadable";
  }
  const sentBack = events.some(
    (e) =>
      e.kind === "send-back" &&
      e.number === pr &&
      inSpan(Date.parse(e.occurredAt), mergedAt, end),
  );
  const fixed = followUps.some(
    (f) =>
      inSpan(Date.parse(f.mergedAt), mergedAt, end) &&
      FIX_OR_REVERT.test(f.title) &&
      namesPr(f, pr),
  );
  if (sentBack || fixed) {
    return "false positive";
  }
  return ports.now < end ? "pending" : "clean";
}

function sampleOf(
  clean: number,
  falsePositives: number,
  unreadable: number,
  span: number,
): UpstreamSample {
  if (falsePositives > 0) {
    return "false positive";
  }
  if (unreadable > 0) {
    return "unreadable";
  }
  return clean >= SAMPLE_PRS && span >= SAMPLE_DAYS * DAY ? "ready" : "too few";
}

export async function upstreamFigures(
  events: readonly LedgerEvent[],
  since: number,
  ports: UpstreamPorts,
): Promise<UpstreamFigures> {
  const numbers = wouldPassNumbers(events, since);
  const verdicts: Verdict[] = [];
  for (const pr of numbers) {
    verdicts.push(await verdictOf(pr, events, ports));
  }
  const tally = (verdict: Verdict) =>
    verdicts.filter((v) => v === verdict).length;
  const clean = tally("clean");
  const falsePositives = tally("false positive");
  return {
    rule: UPSTREAM_RULE,
    warnings: numbers.length,
    heeded: 0,
    overridden: 0,
    unresolved: numbers.length - clean - falsePositives,
    falsePositives,
    sample: sampleOf(
      clean,
      falsePositives,
      tally("unreadable"),
      ports.now - since,
    ),
  };
}

function followUpOf(item: unknown): FollowUp | undefined {
  if (typeof item !== "object" || item === null) {
    return undefined;
  }
  const { title, body, mergedAt } = item as Record<string, unknown>;
  if (typeof title !== "string" || typeof mergedAt !== "string") {
    return undefined;
  }
  return { title, body: typeof body === "string" ? body : "", mergedAt };
}

function followUpsOf(stdout: string): FollowUp[] | undefined {
  let listed: unknown;
  try {
    listed = JSON.parse(stdout);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
  if (!Array.isArray(listed)) {
    return undefined;
  }
  const found = listed.map(followUpOf);
  return found.every((f) => f !== undefined) ? found : undefined;
}

export function ghFollowUpsReader(
  runner: Runner,
  cwd: string,
  note: (line: string) => void,
): ReadFollowUps {
  return async (pr) => {
    const done = await runner.run(
      "gh",
      [
        "pr",
        "list",
        "--state",
        "merged",
        "--search",
        `#${pr}`,
        "--limit",
        "100",
        "--json",
        "title,body,mergedAt",
      ],
      { cwd },
    );
    const found = done.code === 0 ? followUpsOf(done.stdout) : undefined;
    if (found === undefined) {
      note(
        `gh pr list for PR ${pr} gave no merged pull requests (${done.code === 0 ? "unreadable output" : done.stderr.trim()}); its warning counts as unresolved, never clean. Check gh auth status, then rerun the scan.`,
      );
    }
    return found;
  };
}
