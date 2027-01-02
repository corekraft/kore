import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { CommandError, type Runner } from "../runtime/index.js";
import { isTrusted, nextSlices } from "./next-slices.js";
import { buildPacket } from "./packet.js";

export const DEFAULT_LIMIT = 8;
export const RELAY_MODEL = "claude-haiku-5-5";
const ISSUES = "repos/corekraft/kore/issues";
const ISSUE_WEB = "https://github.com/corekraft/kore/issues";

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
  locked<T>(name: string, work: () => Promise<T>): Promise<T>;
  readHandoff(slice: number, title: string): Promise<string | undefined>;
}

export interface TurnStart {
  readonly slice: number;
  readonly turn: number;
  readonly name: string;
}

export interface RelayTick {
  readonly fresh: readonly number[];
  readonly started: readonly TurnStart[];
  readonly refused: readonly string[];
  readonly waiting: readonly number[];
  readonly live: number;
  readonly limit: number;
}

interface RunRecord {
  finishes: number[];
  turns: Record<string, number>;
  pending: Record<string, number>;
}

interface Issue {
  number: number;
  title: string;
  body?: string | null;
  state?: string;
  state_reason?: string | null;
  user?: { login: string; type: string };
}

type Terminal = { name?: string; state?: string };

const sessionName = (slice: number): string => `wayfinder-${slice}`;

async function ghJson(deps: RelayDeps, endpoint: string): Promise<unknown> {
  try {
    return JSON.parse((await deps.runner.run("gh", ["api", endpoint])).stdout);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not read ${endpoint}: ${reason}. Run \`gh api ${endpoint}\` to see the answer, fix that cause, then run again.`, { cause: error });
  }
}

async function finishesOf(deps: RelayDeps, goal: number): Promise<number[]> {
  const list = await ghJson(deps, `${ISSUES}/${goal}/sub_issues?per_page=100`);
  if (!Array.isArray(list)) { throw new Error(`The slices of goal ${goal} are not a list. Run gh api ${ISSUES}/${goal}/sub_issues to see the answer, then run again.`); }
  return (list as Issue[]).filter((slice) => slice.state === "closed" && slice.state_reason === "completed").map((slice) => slice.number);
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
    slice: { title: sliceIssue.title, text: `${sliceIssue.body ?? ""}\n\nThis is turn ${turn} of slice ${slice.number}.` },
    blockers: handoffs,
  });
}

async function liveTerminals(deps: RelayDeps): Promise<Terminal[]> {
  try {
    const { stdout } = await deps.runner.run("hc", ["ls", "--json"]);
    const listed = (JSON.parse(stdout) as { terminals?: Terminal[] }).terminals;
    if (!Array.isArray(listed)) { throw new Error("the answer has no terminals list"); }
    return listed.filter((terminal) => terminal.state === "live");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`hc ls --json did not list the terminals: ${reason}. No turn started. Run hc ls --json to see its output, then run again.`, { cause: error });
  }
}

function parseRecord(text: string | undefined, goal: number): RunRecord {
  if (text === undefined) {
    return { finishes: [], turns: {}, pending: {} };
  }
  let parsed: Partial<RunRecord> = {};
  try {
    parsed = JSON.parse(text) as Partial<RunRecord>;
  } catch {
    parsed = {};
  }
  if (!Array.isArray(parsed.finishes) || typeof parsed.turns !== "object" || parsed.turns === null) {
    throw new Error(`The run record .kore/state/relay/run-${goal}.json is not JSON with a finishes list and a turns object. Fix that file by hand, keeping each turn number, then run again.`);
  }
  return { finishes: parsed.finishes, turns: parsed.turns, pending: parsed.pending ?? {} };
}

async function leftWorktree(deps: RelayDeps, input: RelayRunInput, name: string): Promise<boolean> {
  const { stdout } = await deps.runner.run("git", ["worktree", "list", "--porcelain"], { cwd: input.repoRoot });
  return stdout.split("\n").includes(`worktree ${join(input.repoRoot, ".claude", "worktrees", name)}`);
}

async function spawnTurn(deps: RelayDeps, input: RelayRunInput, slice: number, packet: string): Promise<void> {
  const args = ["skills/bin/harness.mjs", "session", "spawn", "--role", "writer", "--model", RELAY_MODEL, "--name", sessionName(slice), "--worktree", "--idea", String(slice), "--brief", packet];
  await deps.runner.run("node", args, { cwd: input.repoRoot });
}

function settlePending(record: RunRecord, live: Terminal[]): void {
  const names = live.map((terminal) => terminal.name);
  for (const [key, turn] of Object.entries(record.pending)) {
    if (names.includes(sessionName(Number(key)))) {
      record.turns[key] = turn;
    }
    delete record.pending[key];
  }
}

async function startSlice(input: RelayRunInput, deps: RelayDeps, record: RunRecord, slice: Issue): Promise<TurnStart | string> {
  const key = String(slice.number);
  const turn = (record.turns[key] ?? 0) + 1;
  const name = sessionName(slice.number);
  record.pending[key] = turn;
  await deps.state.write(JSON.stringify(record));
  const packet = await packetFor(deps, input.goal, slice, turn);
  if (await leftWorktree(deps, input, name)) {
    delete record.pending[key];
    return `Turn ${turn} of slice ${slice.number} did not start: the worktree .claude/worktrees/${name} is left from an earlier start. Run git worktree remove .claude/worktrees/${name}, then git branch -d ${name}. No turn is recorded, so the next tick tries it again.`;
  }
  try {
    await spawnTurn(deps, input, slice.number, packet);
  } catch (error) {
    if (!(error instanceof CommandError)) { throw error; }
    return `Turn ${turn} of "${slice.title}" (${ISSUE_WEB}/${slice.number}) did not start: ${error.message}. Its intent stays recorded, so the next tick checks hc ls and records the turn if its terminal is live.`;
  }
  record.turns[key] = turn;
  delete record.pending[key];
  return { slice: slice.number, turn, name };
}

async function startWanted(input: RelayRunInput, deps: RelayDeps, record: RunRecord, wanted: Issue[], live: number): Promise<Pick<RelayTick, "started" | "refused" | "waiting">> {
  const started: TurnStart[] = [];
  const refused: string[] = [];
  const waiting: number[] = [];
  let count = live;
  for (const slice of wanted) {
    if (count >= input.limit) {
      waiting.push(slice.number);
      continue;
    }
    const result = await startSlice(input, deps, record, slice);
    if (typeof result === "string") { refused.push(result); } else {
      count += 1;
      started.push(result);
    }
    await deps.state.write(JSON.stringify(record));
  }
  return { started, refused, waiting };
}

async function tick(input: RelayRunInput, deps: RelayDeps): Promise<RelayTick> {
  const goal = (await ghJson(deps, `${ISSUES}/${input.goal}`)) as Issue;
  const author = goal.user ?? { login: "", type: "" };
  if (!isTrusted(author, input.owner)) { throw new Error(`Goal "${goal.title}" (${ISSUE_WEB}/${input.goal}) was filed by ${author.login || "no account"}, not by the --owner login ${input.owner} or a Kore app, so no turn starts for it. Pass the owner's login with --owner, or file the goal from an account the owner trusts, then run again.`); }
  const record = parseRecord(await deps.state.read(), input.goal);
  const live = await liveTerminals(deps);
  settlePending(record, live);
  const fresh = (await finishesOf(deps, input.goal)).filter((number) => !record.finishes.includes(number));
  const gh = async (args: readonly string[]) => (await deps.runner.run("gh", args)).stdout;
  const free = await nextSlices(input.goal, { owner: input.owner, gh });
  const wanted = free.filter((slice) => record.turns[String(slice.number)] === undefined);
  const { started, refused, waiting } = await startWanted(input, deps, record, wanted, live.length);
  record.finishes.push(...fresh);
  await deps.state.write(JSON.stringify(record));
  return { fresh, started, refused, waiting, live: live.length, limit: input.limit };
}

export function relayTick(input: RelayRunInput, deps: RelayDeps): Promise<RelayTick> {
  return deps.locked(`relay-run-${input.goal}`, () => tick(input, deps));
}

export async function relayRun(input: RelayRunInput, deps: RelayDeps, report: (tick: RelayTick) => void, minuteMs = 60_000): Promise<void> {
  for (;;) {
    report(await relayTick(input, deps));
    await new Promise((done) => setTimeout(done, minuteMs));
  }
}

export function fileState(path: string): StateFile {
  return {
    read: async () =>
      readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") {
          return undefined;
        }
        throw error;
      }),
    write: async (text) => {
      await mkdir(dirname(path), { recursive: true });
      const temp = `${path}.${randomUUID()}.tmp`;
      await writeFile(temp, text, "utf8");
      await rename(temp, path);
    },
  };
}
