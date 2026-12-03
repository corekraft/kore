import { JudgeError } from "../judge/index.js";
import type { Clock, Runner } from "../runtime/index.js";

export const CHECKS_BOUND_MS = 540_000;
export const CHECKS_POLL_MS = 15_000;

export type Outcome = "pass" | "fail" | "pending";
export type Settled = "green" | "red" | "pending";

export interface CheckRun {
  name: string;
  outcome: Outcome;
  url: string;
}

export interface ChecksReport {
  state: Settled;
  checks: CheckRun[];
  failed: string[];
  pending: string[];
}

const FIX =
  "Check `gh auth status` and that the PR number is right, then rerun `harness pr checks`.";

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function outcomeOf(entry: Record<string, unknown>): Outcome {
  if (!("status" in entry) && typeof entry["state"] === "string") {
    const state = entry["state"].toUpperCase();
    if (state === "SUCCESS") {
      return "pass";
    }
    return state === "PENDING" || state === "EXPECTED" ? "pending" : "fail";
  }
  if (text(entry["status"]).toUpperCase() !== "COMPLETED") {
    return "pending";
  }
  return ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(
    text(entry["conclusion"]).toUpperCase(),
  )
    ? "pass"
    : "fail";
}

export function checkRuns(view: Record<string, unknown>): CheckRun[] {
  const rollup = Array.isArray(view["statusCheckRollup"])
    ? (view["statusCheckRollup"] as Record<string, unknown>[])
    : [];
  return rollup.map((entry) => ({
    name: text(entry["name"] ?? entry["context"]),
    outcome: outcomeOf(entry),
    url: text(entry["detailsUrl"] ?? entry["targetUrl"]),
  }));
}

function stateOf(total: number, failed: number, pending: number): Settled {
  if (total === 0) {
    return "pending";
  }
  if (failed > 0) {
    return "red";
  }
  return pending > 0 ? "pending" : "green";
}

export function settle(checks: CheckRun[]): ChecksReport {
  const failed = checks.filter((c) => c.outcome === "fail").map((c) => c.name);
  const pending = checks
    .filter((c) => c.outcome === "pending")
    .map((c) => c.name);
  return {
    state: stateOf(checks.length, failed.length, pending.length),
    checks,
    failed,
    pending,
  };
}

export async function readChecks(
  runner: Runner,
  root: string,
  repo: string,
  pr: number,
): Promise<ChecksReport> {
  const done = await runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", repo, "--json", "statusCheckRollup"],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh pr view failed for PR #${pr}: ${done.stderr.trim()}. ${FIX}`,
    );
  }
  let view: unknown;
  try {
    view = JSON.parse(done.stdout);
  } catch {
    view = undefined;
  }
  if (typeof view !== "object" || view === null || Array.isArray(view)) {
    throw new JudgeError(`gh returned unreadable output for PR #${pr}. ${FIX}`);
  }
  return settle(checkRuns(view as Record<string, unknown>));
}

export interface WaitOptions {
  wait: boolean;
  boundMs: number;
  pollMs: number;
}

export async function waitForChecks(
  read: () => Promise<ChecksReport>,
  clock: Clock,
  { wait, boundMs, pollMs }: WaitOptions,
): Promise<ChecksReport> {
  const start = clock.now().getTime();
  for (;;) {
    const result = await read();
    if (!wait || result.state !== "pending") {
      return result;
    }
    if (clock.now().getTime() - start + pollMs > boundMs) {
      return result;
    }
    await clock.sleep(pollMs);
  }
}
