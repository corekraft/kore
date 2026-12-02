import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const bundle = resolve(here, "../../../skills/bin/harness.mjs");
const execFileAsync = promisify(execFile);

const REPORT_TIMEOUT_MS = 60_000;
const T0 = Date.parse("2026-01-02T00:00:00.000Z");
const LARGE = "#1";
const BEFORE_MERGE = 100_000;
const AFTER_MERGE = 50_000;
const SMALL_IDEAS = 3_000;
const SMALL_WRITER_EVENTS = 199;

interface ReportOutput {
  ideas: { total: number; completed: number };
  leadTime: { ideas: { idea: string; seconds: number }[] };
  unmappedEvents: number;
  skippedLines: number;
  scope: { since: string | null; until: string | null; ideas: string[] | null };
  stages: { stage: string; events: number }[];
}

interface Outcome {
  report?: ReportOutput;
  error?: string;
  elapsedMs: number;
}

let seq = 0;

function line(seconds: number, kind: string, fields: object): string {
  seq += 1;
  const occurredAt = new Date(T0 + seconds * 1000).toISOString();
  return JSON.stringify({
    schema: 1,
    id: `e${seq}`,
    source: "claude",
    kind,
    occurredAt,
    recordedAt: occurredAt,
    ...fields,
  });
}

function toolEnd(seconds: number, fields: object): string {
  return line(seconds, "tool.end", {
    tool: "Bash",
    outcome: "success",
    ...fields,
  });
}

function generate(): { text: string; firstAt: string; lastAt: string } {
  const lines: string[] = [];
  for (let i = 0; i < BEFORE_MERGE; i += 1) {
    lines.push(toolEnd(1 + i, { idea: LARGE, agent: "lane-verifier" }));
  }
  const mergeAt = 1 + BEFORE_MERGE;
  lines.push(
    line(mergeAt, "pr.merged", { source: "github", number: 1, idea: LARGE }),
  );
  for (let i = 0; i < AFTER_MERGE; i += 1) {
    lines.push(
      toolEnd(mergeAt + 1 + i, { idea: LARGE, agent: "lane-verifier" }),
    );
  }
  let seconds = mergeAt + AFTER_MERGE + 1;
  lines.push(
    line(seconds, "issue.closed", { source: "github", number: 1, idea: LARGE }),
  );
  for (let k = 2; k < SMALL_IDEAS + 2; k += 1) {
    const idea = `#${k}`;
    for (let j = 0; j < SMALL_WRITER_EVENTS; j += 1) {
      seconds += 1;
      lines.push(toolEnd(seconds, { idea, agent: "lane-writer" }));
    }
    seconds += 1;
    lines.push(
      line(seconds, "issue.closed", { source: "github", number: k, idea }),
    );
  }
  return {
    text: `${lines.join("\n")}\n`,
    firstAt: new Date(T0 + 1_000).toISOString(),
    lastAt: new Date(T0 + seconds * 1_000).toISOString(),
  };
}

async function runReport(
  work: string,
  ledger: string,
  since: string,
  until: string,
): Promise<Outcome> {
  const started = Date.now();
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      [
        bundle,
        "flow",
        "report",
        "--json",
        "--ledger",
        ledger,
        "--since",
        since,
        "--until",
        until,
      ],
      {
        cwd: work,
        env: { ...process.env, KORE_ROOT: work },
        timeout: REPORT_TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024,
      },
    );
    return {
      report: JSON.parse(stdout) as ReportOutput,
      elapsedMs: Date.now() - started,
    };
  } catch (error) {
    return {
      error: failureOf(error),
      elapsedMs: Date.now() - started,
    };
  }
}

function failureOf(error: unknown): string {
  if ((error as { killed?: boolean }).killed === true) {
    return `flow report timed out after ${REPORT_TIMEOUT_MS / 1000} s`;
  }
  return error instanceof Error ? error.message : String(error);
}

function reportOf(outcome: Outcome): ReportOutput {
  if (outcome.report === undefined) {
    throw new Error(`flow report did not finish: ${outcome.error}`);
  }
  return outcome.report;
}

describe("flow report over a large ledger (#2695)", () => {
  let work = "";
  let outcome: Outcome = { elapsedMs: 0 };
  let firstAt = "";
  let lastAt = "";

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), "flow-large-ledger-"));
    const ledger = join(work, "ledger.jsonl");
    const generated = generate();
    writeFileSync(ledger, generated.text);
    firstAt = generated.firstAt;
    lastAt = generated.lastAt;
    const until = new Date(Date.parse(lastAt) + 1).toISOString();
    outcome = await runReport(work, ledger, firstAt, until);
  }, 120_000);

  afterAll(() => {
    rmSync(work, { recursive: true, force: true });
  });

  it("finishes the 750k-event report within 60 s, with no error", () => {
    expect(outcome.error).toBeUndefined();
    expect(outcome.elapsedMs).toBeLessThan(REPORT_TIMEOUT_MS);
  });

  it("reads every generated line as a valid event", () => {
    expect(reportOf(outcome).skippedLines).toBe(0);
  });

  it("counts every generated idea, the large one and each small one", () => {
    const expected = Array.from(
      { length: SMALL_IDEAS + 1 },
      (_, i) => `#${i + 1}`,
    );
    const report = reportOf(outcome);
    expect(report.ideas.total).toBe(SMALL_IDEAS + 1);
    expect(report.leadTime.ideas.map((i) => i.idea)).toEqual(expected);
  });

  it("splits the large idea's events at its first pr.merged, so its count and merge time are the generated ones", () => {
    const report = reportOf(outcome);
    const verify = report.stages.find((s) => s.stage === "verify");
    expect(report.unmappedEvents).toBe(BEFORE_MERGE);
    expect(verify?.events).toBe(AFTER_MERGE);
    expect(report.unmappedEvents + (verify?.events ?? 0)).toBe(
      BEFORE_MERGE + AFTER_MERGE,
    );
  });

  it("states the window from the first event time to one millisecond past the last", () => {
    const report = reportOf(outcome);
    expect(report.scope.since).toBe(firstAt);
    expect(report.scope.until).toBe(
      new Date(Date.parse(lastAt) + 1).toISOString(),
    );
  });
});
