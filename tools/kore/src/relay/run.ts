import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import type { Runner } from "../runtime/index.js";
import { nextSlices } from "./next-slices.js";
import { buildPacket } from "./packet.js";
import { startTurn } from "./start-turn.js";

export const DEFAULT_LIMIT = 8;
export const RELAY_MODEL = "claude-haiku-5-5";
const PROGRAM: readonly [string, ...string[]] = ["claude"];
const ISSUES = "repos/corekraft/kore/issues";

export interface RelayRunInput {
  readonly goal: number;
  readonly owner: string;
  readonly limit: number;
  readonly repoRoot: string;
}

export interface StateFile {
  read(): Promise<string | undefined>;
  write(text: string): Promise<void>;
}

export interface RelayDeps {
  readonly runner: Runner;
  readonly state: StateFile;
  readHandoff(slice: number, title: string): Promise<string | undefined>;
}

export interface TurnStart {
  readonly slice: number;
  readonly turn: number;
  readonly terminal: string;
}

export interface RelayTick {
  readonly fresh: readonly number[];
  readonly started: readonly TurnStart[];
  readonly refused: readonly string[];
}

interface RunRecord {
  finishes: number[];
  turns: Record<string, number>;
}

interface Issue {
  number: number;
  title: string;
  body?: string | null;
  state?: string;
  state_reason?: string | null;
}

async function ghJson(deps: RelayDeps, endpoint: string): Promise<unknown> {
  try {
    return JSON.parse((await deps.runner.run("gh", ["api", endpoint])).stdout);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not read ${endpoint}: ${reason}. Run \`gh api ${endpoint}\` to see the answer, fix that cause, then run again.`,
      { cause: error },
    );
  }
}

async function finishesOf(deps: RelayDeps, goal: number): Promise<number[]> {
  const list = await ghJson(deps, `${ISSUES}/${goal}/sub_issues?per_page=100`);
  if (!Array.isArray(list)) {
    throw new Error(`The slices of goal ${goal} are not a list. Run gh api ${ISSUES}/${goal}/sub_issues to see the answer, then run again.`);
  }
  return (list as Issue[])
    .filter((slice) => slice.state === "closed" && slice.state_reason === "completed")
    .map((slice) => slice.number);
}

async function packetFor(deps: RelayDeps, goal: number, slice: Issue, turn: number): Promise<string> {
  const [goalIssue, sliceIssue, blockers] = (await Promise.all([
    ghJson(deps, `${ISSUES}/${goal}`),
    ghJson(deps, `${ISSUES}/${slice.number}`),
    ghJson(deps, `${ISSUES}/${slice.number}/dependencies/blocked_by?per_page=100`),
  ])) as [Issue, Issue, Issue[]];
  const handoffs = await Promise.all(
    blockers.map(async (blocker) => ({
      title: blocker.title,
      handoff: (await deps.readHandoff(blocker.number, blocker.title)) ?? "No handoff is stored for this blocker.",
    })),
  );
  return buildPacket({
    goalBrief: goalIssue.body ?? "",
    slice: {
      title: sliceIssue.title,
      text: `${sliceIssue.body ?? ""}\n\nThis is turn ${turn} of slice ${slice.number}.`,
    },
    blockers: handoffs,
  });
}

async function liveCount(deps: RelayDeps): Promise<number> {
  try {
    const { stdout } = await deps.runner.run("hc", ["ls", "--json"]);
    const listed = (JSON.parse(stdout) as { terminals?: { state?: string }[] }).terminals;
    if (!Array.isArray(listed)) {
      throw new Error("the answer has no terminals list");
    }
    return listed.filter((terminal) => terminal.state === "live").length;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`hc ls --json did not list the terminals: ${reason}. No turn started. Run hc ls --json to see its output, then run again.`, { cause: error });
  }
}

function parseRecord(text: string | undefined, goal: number): RunRecord {
  if (text === undefined) {
    return { finishes: [], turns: {} };
  }
  const parsed = parseJson(text);
  if (parsed) {
    return parsed;
  }
  throw new Error(`The run record .kore/state/relay/run-${goal}.json is not JSON with a finishes list and a turns object. Fix that file by hand, keeping each turn number, then run again.`);
}

function parseJson(text: string): RunRecord | undefined {
  try {
    const parsed = JSON.parse(text) as Partial<RunRecord>;
    return Array.isArray(parsed.finishes) && typeof parsed.turns === "object" && parsed.turns !== null
      ? { finishes: parsed.finishes, turns: parsed.turns }
      : undefined;
  } catch {
    return undefined;
  }
}

export async function relayTick(input: RelayRunInput, deps: RelayDeps): Promise<RelayTick> {
  const record = parseRecord(await deps.state.read(), input.goal);
  const fresh = (await finishesOf(deps, input.goal)).filter((number) => !record.finishes.includes(number));
  const gh = async (args: readonly string[]) => (await deps.runner.run("gh", args)).stdout;
  const free = await nextSlices(input.goal, { owner: input.owner, gh });
  const wanted = free.filter((slice) => record.turns[String(slice.number)] === undefined);
  let live = await liveCount(deps);
  const started: TurnStart[] = [];
  const refused: string[] = [];
  for (const slice of wanted) {
    if (live >= input.limit) {
      break;
    }
    const key = String(slice.number);
    const turn = (record.turns[key] ?? 0) + 1;
    const packet = await packetFor(deps, input.goal, slice, turn);
    const result = await startTurn({ slice: key, model: RELAY_MODEL, packet, program: PROGRAM, repoRoot: input.repoRoot }, deps.runner);
    if ("error" in result) {
      refused.push(result.error);
      continue;
    }
    live += 1;
    record.turns[key] = turn;
    started.push({ slice: slice.number, turn, terminal: result.terminal });
    await deps.state.write(JSON.stringify(record));
  }
  record.finishes.push(...fresh);
  await deps.state.write(JSON.stringify(record));
  return { fresh, started, refused };
}

export async function relayRun(input: RelayRunInput, deps: RelayDeps, report: (tick: RelayTick) => void, minuteMs = 60_000): Promise<void> {
  for (;;) {
    report(await relayTick(input, deps));
    await new Promise((done) => setTimeout(done, minuteMs));
  }
}

export function fileState(path: string): StateFile {
  return {
    async read() {
      try {
        return await readFile(path, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return undefined;
        }
        throw error;
      }
    },
    async write(text) {
      await mkdir(dirname(path), { recursive: true });
      const temp = `${path}.${randomUUID()}.tmp`;
      await writeFile(temp, text, "utf8");
      await rename(temp, path);
    },
  };
}
