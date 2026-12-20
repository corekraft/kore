import { vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { measureRuns } from "./run-measure.js";

export type Raw = Record<string, unknown>;

interface World {
  remaining: number;
  runs: Raw[];
  failRuns?: string;
}

export const REPO = "corekraft/kore";
export const NOW = new Date("2026-12-20T12:00:00Z");
export const SINCE = "2026-12-19T12:00:00Z";
const BASE = Date.parse(SINCE);

export const at = (seconds: number) =>
  new Date(BASE + seconds * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

export function run(
  id: number,
  file: string,
  created: number,
  timing: { queue: number; wall: number; attempt?: number },
): Raw {
  return {
    id,
    path: `.github/workflows/${file}`,
    run_attempt: timing.attempt ?? 1,
    created_at: at(created),
    run_started_at: at(created + timing.queue),
    updated_at: at(created + timing.queue + timing.wall),
  };
}

const ok = (value: unknown): RunResult => ({
  stdout: JSON.stringify(value),
  stderr: "",
  code: 0,
});

function answer(w: World, args: readonly string[]): RunResult {
  const path = args[1] ?? "";
  if (path === "rate_limit") {
    return ok({ resources: { core: { remaining: w.remaining, reset: 0 } } });
  }
  const url = new URL(`https://api.github.com/${path}`);
  if (url.pathname === `/repos/${REPO}/actions/runs`) {
    if (w.failRuns !== undefined) {
      return { stdout: "", stderr: w.failRuns, code: 1 };
    }
    const [start = "", end = ""] = (
      url.searchParams.get("created") ?? ""
    ).split("..");
    const page = Number(url.searchParams.get("page") ?? "1");
    const inWindow = w.runs.filter(
      (item) =>
        String(item["created_at"]) >= start &&
        String(item["created_at"]) <= end,
    );
    return ok({
      total_count: inWindow.length,
      workflow_runs: inWindow.slice((page - 1) * 100, page * 100),
    });
  }
  return { stdout: "", stderr: `unexpected call ${args.join(" ")}`, code: 1 };
}

export function measure(over: Partial<World> = {}) {
  const w: World = { remaining: 4000, runs: [], ...over };
  const runner = vi.fn<Runner["run"]>((_command, args) =>
    Promise.resolve(answer(w, args)),
  );
  return {
    runner,
    result: measureRuns({ runner: { run: runner } }, { repo: REPO, now: NOW }),
  };
}

export const listCalls = (runner: { mock: { calls: unknown[][] } }) =>
  runner.mock.calls.filter(
    ([, args]) => (args as string[])[1] !== "rate_limit",
  );
