import { blocksOf, type Transcript } from "./retro-transcript.js";

const REPLAYED_TOOLS: ReadonlySet<string> = new Set([
  "Bash",
  "Read",
  "Write",
  "Edit",
]);

export interface Window {
  since: number;
  until: number;
}

export interface WindowCall {
  session: string;
  line: number;
  at: string;
  cwd: string;
  tool: string;
  input: Record<string, unknown>;
}

export type Judged =
  | { action: "allow" }
  | { action: "warn"; rule: string }
  | { action: "block"; rule: string };

export type Judge = (call: WindowCall) => Promise<Judged>;

export interface Changed {
  session: string;
  line: number;
  at: string;
  tool: string;
  command?: string;
  path?: string;
}

export interface ReplayReport {
  rule: string;
  examined: number;
  empty: boolean;
  changed: Changed[];
}

export interface ReplayInput {
  rule: string;
  calls: readonly WindowCall[];
  before: Judge;
  after: Judge;
}

export function callsInWindow(
  transcripts: readonly Transcript[],
  window: Window,
  root: string,
): WindowCall[] {
  const calls: WindowCall[] = [];
  for (const transcript of transcripts) {
    for (const event of transcript.events) {
      const stamp = Date.parse(event.timestamp ?? "");
      if (
        event.type !== "assistant" ||
        !(stamp >= window.since && stamp < window.until)
      ) {
        continue;
      }
      for (const block of blocksOf(event)) {
        if (
          block.type !== "tool_use" ||
          !REPLAYED_TOOLS.has(block.name ?? "")
        ) {
          continue;
        }
        calls.push({
          session: transcript.id,
          line: event.line,
          at: event.timestamp ?? "",
          cwd: event.cwd ?? root,
          tool: block.name ?? "",
          input: block.input ?? {},
        });
      }
    }
  }
  return calls;
}

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : "";

function entryOf(call: WindowCall): Changed {
  const where = {
    session: call.session,
    line: call.line,
    at: call.at,
    tool: call.tool,
  };
  return call.tool === "Bash"
    ? { ...where, command: textOf(call.input["command"]) }
    : { ...where, path: textOf(call.input["file_path"]) };
}

function onceEach(judge: Judge): Judge {
  const seen = new Map<string, Promise<Judged>>();
  return (call) => {
    const key = JSON.stringify([call.tool, call.cwd, call.input]);
    let verdict = seen.get(key);
    if (verdict === undefined) {
      verdict = judge(call);
      seen.set(key, verdict);
    }
    return verdict;
  };
}

export async function replayRule({
  rule,
  calls,
  before,
  after,
}: ReplayInput): Promise<ReplayReport> {
  const judgeBefore = onceEach(before);
  const judgeAfter = onceEach(after);
  const changed: Changed[] = [];
  for (const call of calls) {
    const refused = await judgeBefore(call);
    const allowed = await judgeAfter(call);
    const wasRefusedByRule =
      refused.action === "block" && refused.rule === rule;
    if (wasRefusedByRule && allowed.action !== "block") {
      changed.push(entryOf(call));
    }
  }
  return {
    rule,
    examined: calls.length,
    empty: changed.length === 0,
    changed,
  };
}
