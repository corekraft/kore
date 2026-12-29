import { vi } from "vitest";
import { DEFAULT_COST, type parseHarnessConfig } from "../flow/index.js";
import type { PrView, Report } from "../judge/index.js";
import type { RunResult } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { launchedJudge } from "./judge-launched-support.js";

type HarnessConfig = Exclude<
  ReturnType<typeof parseHarnessConfig>,
  { error: string }
>;

export const ROOT = "/repo";
export const REPO = "corekraft/kore";
export const CLOCK = { now: () => new Date("2026-01-02T03:04:05Z") };
export const OK = { code: 0, stdout: "", stderr: "" };
export const JUDGE_ENV = { KORE_ROLE: "judge", KORE_AGENT: "judge-test" };
export const DECLARED_BODY =
  "Adds the change.\n\nSafety pattern: feature-flagged";

const BODY_READ: RunResult = {
  code: 0,
  stdout: JSON.stringify({ body: DECLARED_BODY }),
  stderr: "",
};

function answerOf(args: readonly string[]): RunResult {
  return args[1] === "view" && args.includes("body") ? BODY_READ : OK;
}

export function contextOf(
  operand: string | undefined,
  options: Record<string, string | boolean> = {},
  json = false,
  extra: Record<string, unknown> = {},
) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const run = vi
    .fn()
    .mockImplementation((_command: string, args: readonly string[]) =>
      Promise.resolve(answerOf(args)),
    );
  const context = contextWith(
    {
      root: vi.fn().mockResolvedValue(ROOT),
      runner: { run },
      clock: CLOCK,
      stdout,
      stderr,
      env: JUDGE_ENV,
      ...launchedJudge(),
      ...extra,
    },
    options,
    json,
    operand,
  );
  return { context, run, stdout, stderr };
}

export function reportOf(overrides: Partial<Report> = {}): Report {
  return {
    pr: 42,
    ok: true,
    head: "abc1234",
    reviewers: [],
    pattern: undefined,
    idea: undefined,
    declaration: { ok: true },
    ...overrides,
  };
}

export function prView(overrides: Partial<PrView> = {}): PrView {
  return {
    baseSha: "base1234",
    body: "",
    comments: [],
    headCommittedAt: undefined,
    headSha: "abcdef1234",
    rollup: [],
    ...overrides,
  };
}

export function harnessConfig(
  overrides: Partial<HarnessConfig> = {},
): HarnessConfig {
  return { cost: DEFAULT_COST, ...overrides };
}
