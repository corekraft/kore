import { ghJson } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { workflowOf, sampleRuns, SAMPLE_SEED } from "./run-measure-sample.js";
import { field, records, type Got, type Raw } from "./run-measure-support.js";
import { checkRoom, listRuns } from "./run-measure-window.js";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const PAUSE_MS = 2000;
const SAMPLE_SIZE = 100;
const PAGE = 100;

export interface JobTotal {
  workflow: string;
  job: string;
  jobs: number;
  queueSecondsTotal: number;
  queueSecondsMax: number;
  runnerMinutes: number;
}

export interface JobMeasureInput {
  repo: string;
  now: Date;
  seed?: string;
  sleep?: (ms: number) => Promise<void>;
}

export interface JobMeasure {
  sampledRuns: number;
  jobCalls: number;
  listCalls: number;
  ghCalls: number;
  totals: JobTotal[];
}

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const instant = (value: unknown): number =>
  typeof value === "string" ? Date.parse(value) : NaN;

function addJob(totals: Map<string, JobTotal>, workflow: string, job: Raw) {
  const queued = instant(job["created_at"]);
  const started = instant(job["started_at"]);
  const done = instant(job["completed_at"]);
  if (
    job["conclusion"] === "skipped" ||
    Number.isNaN(queued) ||
    Number.isNaN(started) ||
    started < queued
  ) {
    return;
  }
  const name = text(job["name"]);
  const key = JSON.stringify([workflow, name]);
  const total = totals.get(key) ?? {
    workflow,
    job: name,
    jobs: 0,
    queueSecondsTotal: 0,
    queueSecondsMax: 0,
    runnerMinutes: 0,
  };
  const seconds = Math.round((started - queued) / 1000);
  total.jobs += 1;
  total.queueSecondsTotal += seconds;
  total.queueSecondsMax = Math.max(total.queueSecondsMax, seconds);
  if (!Number.isNaN(done) && done >= started) {
    total.runnerMinutes += Math.ceil((done - started) / MINUTE_MS);
  }
  totals.set(key, total);
}

export function jobTotalsOf(
  sampled: { workflow: string; jobs: Raw[] }[],
): JobTotal[] {
  const totals = new Map<string, JobTotal>();
  for (const { workflow, jobs } of sampled) {
    for (const job of jobs) {
      addJob(totals, workflow, job);
    }
  }
  return [...totals.values()].sort(
    (a, b) =>
      a.workflow.localeCompare(b.workflow) || a.job.localeCompare(b.job),
  );
}

async function jobsOf(
  runner: Runner,
  repo: string,
  id: number,
): Promise<Got<Raw[]>> {
  const value = await ghJson(runner, "api actions run jobs", [
    "api",
    `repos/${repo}/actions/runs/${id}/jobs?per_page=${PAGE}`,
  ]);
  if (typeof value === "string") {
    return { ok: false, message: value };
  }
  const listed = records(field(value, "jobs"));
  if (listed.length >= PAGE) {
    return {
      ok: false,
      message: `Run ${id} has ${listed.length} jobs, a full page of ${PAGE}, and this read does not page the jobs of a run yet, so it refuses rather than read part of them. Add paging to the jobs call in run-measure-jobs.ts.`,
    };
  }
  return { ok: true, value: listed };
}

export async function measureJobs(
  runner: Runner,
  input: JobMeasureInput,
): Promise<Got<JobMeasure>> {
  const end = input.now.getTime();
  const listed = await listRuns(runner, input.repo, {
    start: end - DAY_MS,
    end,
  });
  if (!listed.ok) {
    return listed;
  }
  const sample = sampleRuns(listed.value.runs, {
    size: SAMPLE_SIZE,
    seed: input.seed ?? SAMPLE_SEED,
  });
  const room = await checkRoom(runner, sample.length, "job calls");
  if (!room.ok) {
    return room;
  }
  const pause =
    input.sleep ??
    ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const sampled: { workflow: string; jobs: Raw[] }[] = [];
  for (const [index, run] of sample.entries()) {
    if (index > 0) {
      await pause(PAUSE_MS);
    }
    const jobs = await jobsOf(runner, input.repo, Number(run["id"]));
    if (!jobs.ok) {
      return jobs;
    }
    sampled.push({ workflow: workflowOf(run), jobs: jobs.value });
  }
  return {
    ok: true,
    value: {
      sampledRuns: sample.length,
      jobCalls: sample.length,
      listCalls: listed.value.listCalls,
      ghCalls: 1 + listed.value.listCalls + 1 + sample.length,
      totals: jobTotalsOf(sampled),
    },
  };
}
