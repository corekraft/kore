import type { Terminal } from "../terminal/index.js";
import {
  holdsOtherOwnerAddress,
  holdsPathStart,
  outsideAllowedAddresses,
} from "./redaction.js";

export const LANE = "undercurrent";
export const LEAD = "undercurrent-lead";

const TEXT_LIMIT = 80;
const LIST_LIMIT = 10;
const HOUR_MS = 3_600_000;
const SECTION = "## Cockpit";
const NOTE_LIMIT = 5;
const LANE_NAME = /^[a-z0-9-]{1,40}$/;
const LINE_HELP =
  "is not a Cockpit line. Write `Goal:`, `Now:`, `Blocker:`, `Blocker since <UTC time>:`, `Ask <lane>:`, `Writer <terminal name>` or `Pull #<n> waits on <lane>`.";

const RELATIVE_PATH = /[\w.-]+\/[\w.-]+\/|[\w-]+\/[\w-]+\.[a-z]{1,5}\b/;

export interface Cockpit {
  goal: string;
  now: string;
  blockers: { text: string; sinceHours: number | null }[];
  asks: { text: string; to: string }[];
  waits: Map<number, string | null>;
  writers: Set<string>;
}

function hoursSince(since: number, observedAt: Date): number {
  return Math.max(0, Math.floor((observedAt.getTime() - since) / HOUR_MS));
}

function addLine(found: Cockpit, line: string, observedAt: Date): boolean {
  const [, key, value] = /^(Goal|Now): (.+)$/.exec(line) ?? [];
  if (value !== undefined) {
    found[key === "Goal" ? "goal" : "now"] = value;
    return true;
  }
  const [, to, ask] = /^Ask ([^\s:]+): (.+)$/.exec(line) ?? [];
  if (to !== undefined && ask !== undefined) {
    found.asks.push({ text: ask, to });
    return true;
  }
  const [, writer] = /^Writer (\S+)$/.exec(line) ?? [];
  if (writer !== undefined) {
    found.writers.add(writer);
    return true;
  }
  const [, pull, waitingOn] =
    /^Pull #(\d+)(?: waits on (\S+))?$/.exec(line) ?? [];
  if (pull !== undefined) {
    found.waits.set(Number(pull), waitingOn ?? null);
    return true;
  }
  const [, since, blocker] =
    /^Blocker(?: since (\S+))?: (.+)$/.exec(line) ?? [];
  const sinceMs = since === undefined ? undefined : Date.parse(since);
  if (blocker === undefined || Number.isNaN(sinceMs)) {
    return false;
  }
  found.blockers.push({
    text: blocker,
    sinceHours: sinceMs === undefined ? null : hoursSince(sinceMs, observedAt),
  });
  return true;
}

function limitProblem({ blockers, asks, waits }: Cockpit): string | undefined {
  if (blockers.length > NOTE_LIMIT || asks.length > NOTE_LIMIT) {
    return `is one blocker or ask too many. A lane record holds at most ${NOTE_LIMIT} of each. Remove the line.`;
  }
  const lanes = [...asks.map((ask) => ask.to), ...waits.values()];
  if (!lanes.every((lane) => lane === null || LANE_NAME.test(lane))) {
    return "names no lane. Write a lane name of a to z, 0 to 9 and `-`, at most 40 characters, such as `owner-main`.";
  }
  return undefined;
}

export function cockpitOf(
  handoff: string,
  path: string,
  observedAt: Date,
): Cockpit | string {
  const found: Cockpit = {
    goal: "",
    now: "",
    blockers: [],
    asks: [],
    waits: new Map(),
    writers: new Set(),
  };
  let inside = false;
  for (const [index, raw] of handoff.split("\n").entries()) {
    const line = raw.trim().replace(/^- /, "");
    if (line.startsWith("#")) {
      inside = line === SECTION;
    } else if (inside && line !== "") {
      const problem = addLine(found, line, observedAt)
        ? limitProblem(found)
        : LINE_HELP;
      if (problem !== undefined) {
        return `Line ${index + 1} of ${path} ${problem}`;
      }
    }
  }
  if (found.goal === "" || found.now === "") {
    const label = found.goal === "" ? "Goal" : "Now";
    return `${path} has no \`${label}:\` line under \`${SECTION}\`. Add the section with one \`Goal:\` line and one \`Now:\` line, then run the command again.`;
  }
  return found;
}

export interface SessionFact {
  role: string;
  terminal?: string | undefined;
  createdAt: string;
}

const LIVE_STATES = {
  idle: "working",
  working: "working",
  done: "done",
  blocked: "stopped",
  error: "failed",
} as const;

function stateOf(terminal: Terminal) {
  if (terminal.state === "live") {
    return LIVE_STATES[terminal.status ?? "working"];
  }
  if (terminal.exitCode === undefined) {
    return "stopped";
  }
  return terminal.exitCode === 0 ? "done" : "failed";
}

function createdAtOf({ createdMs }: Terminal): string | undefined {
  return createdMs === undefined
    ? undefined
    : new Date(createdMs).toISOString();
}

export async function writersOf(
  terminals: readonly Terminal[],
  sessionOf: (name: string) => Promise<SessionFact | undefined>,
  merged: ReadonlySet<string>,
  named: ReadonlySet<string> = new Set(),
) {
  const leads = new Set(
    terminals.filter((each) => each.name === LEAD).map((each) => each.id),
  );
  const writers = [];
  for (const terminal of terminals) {
    const { name, parent } = terminal;
    if (name === undefined) {
      continue;
    }
    const listed = terminal.state === "live" && named.has(name);
    if (!listed && !(parent !== undefined && leads.has(parent))) {
      continue;
    }
    const session = await sessionOf(name);
    const own = session?.terminal === terminal.id ? session : undefined;
    const startedAt = own?.createdAt ?? createdAtOf(terminal);
    if ((!listed && own?.role !== "writer") || startedAt === undefined) {
      continue;
    }
    const state = stateOf(terminal);
    const unmerged = state === "failed" ? "failed" : "none";
    writers.push({
      name,
      runtime: "host",
      state,
      startedAt,
      startMs: null,
      memoryMb: null,
      outcome: merged.has(name) ? "merged" : unmerged,
    });
  }
  return writers.sort(
    (left, right) =>
      Number(right.state === "working") - Number(left.state === "working") ||
      right.startedAt.localeCompare(left.startedAt),
  );
}

export interface PullNode {
  number: number;
  title: string;
  url: string;
  headRefName: string;
  isCrossRepository: boolean;
  commits: {
    nodes: { commit: { statusCheckRollup: { state: string } | null } }[];
  };
}

const CHECKS: Record<string, string> = {
  SUCCESS: "passing",
  FAILURE: "failing",
  ERROR: "failing",
  PENDING: "running",
  EXPECTED: "running",
};

export function pullsOf(
  open: readonly PullNode[],
  heads: ReadonlySet<string>,
  waits: Cockpit["waits"],
) {
  return open
    .filter(
      (pull) =>
        !pull.isCrossRepository &&
        (heads.has(pull.headRefName) || waits.has(pull.number)),
    )
    .sort(
      (left, right) =>
        Number(waits.has(right.number)) - Number(waits.has(left.number)),
    )
    .map((pull) => ({
      title: pull.title,
      url: pull.url,
      checks:
        CHECKS[pull.commits.nodes[0]?.commit.statusCheckRollup?.state ?? ""] ??
        "none",
      waitingOn: waits.get(pull.number) ?? null,
    }));
}

export interface LaneParts {
  observedAt: string;
  lastActivityAt: string;
  cockpit: Cockpit;
  pulls: ReturnType<typeof pullsOf>;
  writers: Awaited<ReturnType<typeof writersOf>>;
}

export function sentTextOf(text: string): string {
  const chars = Array.from(text);
  if (chars.length <= TEXT_LIMIT) {
    return text;
  }
  const oneMore = chars.slice(0, TEXT_LIMIT + 1).join("");
  const kept = oneMore.replace(/\S*$/u, "").trimEnd();
  return kept === "" ? "text not shown" : kept;
}

export function laneRecordOf(parts: LaneParts) {
  const { cockpit } = parts;
  return {
    schemaVersion: 1,
    observedAt: parts.observedAt,
    name: LANE,
    goal: sentTextOf(cockpit.goal),
    now: sentTextOf(cockpit.now),
    lastActivityAt: parts.lastActivityAt,
    blockers: cockpit.blockers.map((each) => ({
      ...each,
      text: sentTextOf(each.text),
    })),
    asks: cockpit.asks.map((each) => ({
      ...each,
      text: sentTextOf(each.text),
    })),
    pulls: parts.pulls
      .slice(0, LIST_LIMIT)
      .map((each) => ({ ...each, title: sentTextOf(each.title) })),
    writers: parts.writers.slice(0, LIST_LIMIT),
    bench: [],
  };
}

function nameTexts(pointer: string, name: string): [string, string][] {
  return [
    [pointer, name],
    [pointer, name.replace(/[-_.]+/g, " ")],
  ];
}

export function freeTextsOf({
  cockpit,
  pulls,
  writers,
}: LaneParts): [string, string][] {
  return [
    ["$.goal", cockpit.goal],
    ["$.now", cockpit.now],
    ...cockpit.blockers.map((each, i): [string, string] => [
      `$.blockers[${i}].text`,
      each.text,
    ]),
    ...cockpit.asks.flatMap((each, i): [string, string][] => [
      [`$.asks[${i}].text`, each.text],
      ...nameTexts(`$.asks[${i}].to`, each.to),
    ]),
    ...pulls
      .slice(0, LIST_LIMIT)
      .flatMap((each, i): [string, string][] => [
        [`$.pulls[${i}].title`, each.title],
        ...nameTexts(`$.pulls[${i}].waitingOn`, each.waitingOn ?? ""),
      ]),
    ...writers
      .slice(0, LIST_LIMIT)
      .flatMap((each, i) => nameTexts(`$.writers[${i}].name`, each.name)),
  ];
}

export function holdsPathOrAddress(text: string): boolean {
  return (
    text.includes("@") ||
    holdsPathStart(text) ||
    holdsOtherOwnerAddress(text) ||
    RELATIVE_PATH.test(outsideAllowedAddresses(text))
  );
}
