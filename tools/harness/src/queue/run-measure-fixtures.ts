import { vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import type { Raw } from "./run-measure-support.js";

export const REPO = "corekraft/kore";
export const BASE = Date.parse("2026-12-19T12:00:00Z");

const at = (seconds: number) =>
  new Date(BASE + seconds * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

export const run = (id: number, created: number): Raw => ({
  id,
  path: ".github/workflows/check.yml",
  run_attempt: 1,
  created_at: at(created),
  run_started_at: at(created + 60),
  updated_at: at(created + 600),
});

export interface Timing {
  queue: number;
  wall: number;
  attempt?: number;
}

export const timedRun = (
  id: number,
  file: string,
  created: number,
  timing: Timing,
): Raw => ({
  id,
  path: `.github/workflows/${file}`,
  run_attempt: timing.attempt ?? 1,
  created_at: at(created),
  run_started_at: at(created + timing.queue),
  updated_at: at(created + timing.queue + timing.wall),
});

interface World {
  remaining?: number;
  runs?: Raw[];
  failRuns?: string;
  jobs?: Record<number, Raw[]>;
  failJobs?: string;
}

export const timedJob = (
  name: string,
  created: number,
  timing: { queue: number; run: number; skipped?: boolean },
): Raw => ({
  name,
  conclusion: timing.skipped === true ? "skipped" : "success",
  created_at: at(created),
  started_at: at(created + timing.queue),
  completed_at: at(created + timing.queue + timing.run),
});

const ok = (value: unknown): RunResult => ({
  stdout: JSON.stringify(value),
  stderr: "",
  code: 0,
});

function answer(world: World, args: readonly string[]): RunResult {
  const path = args[1] ?? "";
  if (path === "rate_limit") {
    const remaining = world.remaining ?? 4000;
    return ok({ resources: { core: { remaining, reset: 0 } } });
  }
  const url = new URL(`https://api.github.com/${path}`);
  if (url.pathname === `/repos/${REPO}/actions/runs`) {
    if (world.failRuns !== undefined) {
      return { stdout: "", stderr: world.failRuns, code: 1 };
    }
    const [start = "", end = ""] = (
      url.searchParams.get("created") ?? ""
    ).split("..");
    const page = Number(url.searchParams.get("page") ?? "1");
    const inWindow = (world.runs ?? []).filter(
      (item) =>
        String(item["created_at"]) >= start &&
        String(item["created_at"]) <= end,
    );
    return ok({
      total_count: inWindow.length,
      workflow_runs: inWindow.slice((page - 1) * 100, page * 100),
    });
  }
  const jobs = url.pathname.match(
    /^\/repos\/[^/]+\/[^/]+\/actions\/runs\/(\d+)\/jobs$/,
  );
  if (jobs !== null) {
    if (world.failJobs !== undefined) {
      return { stdout: "", stderr: world.failJobs, code: 1 };
    }
    const listed = world.jobs?.[Number(jobs[1])] ?? [];
    return ok({ total_count: listed.length, jobs: listed });
  }
  return { stdout: "", stderr: `unexpected call ${args.join(" ")}`, code: 1 };
}

export function fakeGh(world: World = {}) {
  const exec = vi.fn<Runner["run"]>((_command, args) =>
    Promise.resolve(answer(world, args)),
  );
  return { runner: { run: exec }, calls: () => exec.mock.calls };
}
