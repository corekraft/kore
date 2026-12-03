import type { CliDeps } from "../runtime/index.js";
import type {
  Status,
  Terminal,
  TerminalError,
  Terminals,
  Waited,
} from "../terminal/index.js";
import { hcMessage } from "./backend.js";
import type { SessionRecord, SessionRegistry } from "./registry.js";
import { readReport, reportPath, type Report } from "./report-file.js";

export const READ_LINES = 40;

export interface ReportWait {
  name: string;
  model: string;
  outcome: "done" | "blocked";
  summary: string;
  seq?: number;
}

type WaitDeps = Pick<CliDeps, "fs" | "clock">;

function isBlocked(status: Status | undefined): status is "blocked" | "error" {
  return status === "blocked" || status === "error";
}

function failure(name: string, error: TerminalError): { error: string } {
  return { error: `Session ${name}: ${hcMessage(error)}` };
}

function blocked(record: SessionRecord, summary: string): ReportWait {
  return {
    name: record.name,
    model: record.model,
    outcome: "blocked",
    summary,
  };
}

const STOPPED = "stopped without a report";

function seqFloor(record: SessionRecord): number {
  return Math.max(record.reportSeq ?? 0, record.reportBaseline ?? 0);
}

async function stoppedSummary(
  deps: WaitDeps,
  cwd: string,
  record: SessionRecord,
): Promise<string> {
  const path = reportPath(cwd, record.name);
  const floor = seqFloor(record);
  const found = await readReport(deps.fs, path);
  const holds =
    found === undefined
      ? "there is none"
      : `it holds seq ${found.seq}, which is not newer`;
  return `${STOPPED}\nchecked ${path} for a report newer than seq ${floor}: ${holds}`;
}

async function unread(
  deps: WaitDeps,
  cwd: string,
  record: SessionRecord,
): Promise<Report | undefined> {
  const report = await readReport(deps.fs, reportPath(cwd, record.name));
  return report !== undefined && report.seq > seqFloor(record)
    ? report
    : undefined;
}

async function consume(
  registry: Pick<SessionRegistry, "write">,
  record: SessionRecord,
  report: Report,
): Promise<ReportWait> {
  await registry.write({
    ...record,
    reportSeq: report.seq,
    result: { outcome: report.outcome, summary: report.summary, at: report.at },
  });
  return {
    name: record.name,
    model: record.model,
    outcome: report.outcome,
    summary: report.summary,
    seq: report.seq,
  };
}

async function settleStopped(
  deps: WaitDeps,
  registry: Pick<SessionRegistry, "write">,
  record: SessionRecord,
  summary: string,
): Promise<void> {
  if (record.result !== undefined || record.reportSeq !== undefined) {
    return;
  }
  await registry.write({
    ...record,
    result: {
      outcome: "blocked",
      summary,
      at: deps.clock.now().toISOString(),
    },
  });
}

async function blockedByStatus(
  deps: WaitDeps,
  registry: Pick<SessionRegistry, "write">,
  record: SessionRecord,
  status: "blocked" | "error",
): Promise<ReportWait> {
  const summary = `reported ${status} and wrote no report`;
  await settleStopped(deps, registry, record, summary);
  return blocked(record, summary);
}

function stillWorking(
  name: string,
  terminal: string,
  timeoutMs: number,
): { error: string } {
  return {
    error: `Session ${name} is still working: no report and no stop within ${timeoutMs / 1000} seconds. Run session wait ${name} again, or read the terminal with hc read ${terminal}.`,
  };
}

interface Settling {
  deps: WaitDeps;
  terminals: Terminals;
  registry: Pick<SessionRegistry, "write">;
  record: SessionRecord;
  cwd: string;
  terminal: string;
}

async function settleWoken(
  s: Settling,
): Promise<ReportWait | { error: string } | undefined> {
  const fresh = await unread(s.deps, s.cwd, s.record);
  if (fresh !== undefined) {
    return consume(s.registry, s.record, fresh);
  }
  const now = await s.terminals.get(s.terminal);
  if ("error" in now) {
    return failure(s.record.name, now);
  }
  return isBlocked(now.status)
    ? await blockedByStatus(s.deps, s.registry, s.record, now.status)
    : undefined;
}

function turnHasEnded(view: Terminal): boolean {
  return (
    view.state === "finished" ||
    ((view.status === "idle" || view.status === "done") && (view.turn ?? 0) > 0)
  );
}

async function stopped(s: Settling): Promise<boolean | { error: string }> {
  const view = await s.terminals.get(s.terminal);
  if ("error" in view) {
    return failure(s.record.name, view);
  }
  return turnHasEnded(view);
}

async function awaitStop(
  s: Settling,
  waited: Waited | TerminalError,
  deadline: number,
  timeoutMs: number,
): Promise<ReportWait | { error: string } | undefined> {
  if (
    "error" in waited &&
    waited.error.kind !== "woke" &&
    waited.error.kind !== "timeout"
  ) {
    return failure(s.record.name, waited);
  }
  const settled = await settleWoken(s);
  if (settled !== undefined) {
    return settled;
  }
  if (!("error" in waited)) {
    const ended = await stopped(s);
    if (typeof ended === "object") {
      return ended;
    }
    if (ended) {
      return undefined;
    }
  }
  const left = deadline - s.deps.clock.now().getTime();
  if (left <= 0) {
    return stillWorking(s.record.name, s.terminal, timeoutMs);
  }
  return awaitStop(
    s,
    await s.terminals.wait({ terminal: s.terminal }, left),
    deadline,
    timeoutMs,
  );
}

async function waitForFinish(
  s: Settling,
  timeoutMs: number,
): Promise<ReportWait | { error: string } | undefined> {
  const deadline = s.deps.clock.now().getTime() + timeoutMs;
  return awaitStop(
    s,
    await s.terminals.wait({ terminal: s.terminal }, timeoutMs),
    deadline,
    timeoutMs,
  );
}

export async function waitForReport(
  deps: WaitDeps,
  terminals: Terminals,
  registry: Pick<SessionRegistry, "write">,
  record: SessionRecord,
  timeoutMs: number,
): Promise<ReportWait | { error: string }> {
  const { name } = record;
  if (record.terminal === undefined) {
    return {
      error: `Session ${name} has no hc terminal recorded; start it again with session spawn.`,
    };
  }
  const terminal = record.terminal;
  const view = await terminals.get(terminal);
  if ("error" in view) {
    return failure(name, view);
  }
  const s: Settling = {
    deps,
    terminals,
    registry,
    record,
    cwd: view.cwd,
    terminal,
  };
  const early = await settleWoken(s);
  if (early !== undefined) {
    return early;
  }
  const settled = await waitForFinish(s, timeoutMs);
  if (settled !== undefined) {
    return settled;
  }
  const after = await unread(deps, view.cwd, record);
  if (after !== undefined) {
    return consume(registry, record, after);
  }
  const last = await terminals.read(terminal, READ_LINES);
  if ("error" in last) {
    return failure(name, last);
  }
  const summary = await stoppedSummary(deps, view.cwd, record);
  await settleStopped(deps, registry, record, summary);
  return blocked(
    record,
    last.text === "" ? summary : `${summary}\n${last.text}`,
  );
}

export async function readSettledOnce(
  deps: WaitDeps,
  terminals: Terminals,
  registry: Pick<SessionRegistry, "write">,
  record: SessionRecord,
): Promise<ReportWait | { error: string } | undefined> {
  if (record.terminal === undefined) {
    return {
      error: `Session ${record.name} has no hc terminal recorded; start it again with session spawn.`,
    };
  }
  const view = await terminals.get(record.terminal);
  if ("error" in view) {
    return failure(record.name, view);
  }
  const settled = await settleWoken({
    deps,
    terminals,
    registry,
    record,
    cwd: view.cwd,
    terminal: record.terminal,
  });
  if (settled !== undefined || view.state !== "finished") {
    return settled;
  }
  const summary = await stoppedSummary(deps, view.cwd, record);
  await settleStopped(deps, registry, record, summary);
  return blocked(record, summary);
}

export function formatReportWait(result: ReportWait): string {
  return `${result.name} (${result.model}) ${result.outcome}: ${result.summary}\n`;
}
