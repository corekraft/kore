import { vi } from "vitest";
import { DEFAULT_COST, type parseHarnessConfig } from "../flow/index.js";
import type { PrView, Report } from "../judge/index.js";
import { contextWith } from "./command-support.js";

type HarnessConfig = Exclude<
  ReturnType<typeof parseHarnessConfig>,
  { error: string }
>;

export const ROOT = "/repo";
export const REPO = "corekraft/kore";
export const CLOCK = { now: () => new Date("2026-01-02T03:04:05Z") };
export const OK = { code: 0, stdout: "", stderr: "" };
export const NOT_BEHIND_MAIN = { code: 0, stdout: "0\n", stderr: "" };
export const JUDGE_ENV = { KORE_ROLE: "judge", KORE_AGENT: "judge-test" };

export function contextOf(
  operand: string | undefined,
  options: Record<string, string | boolean> = {},
  json = false,
  extra: Record<string, unknown> = {},
) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const run = vi.fn().mockResolvedValue(OK);
  const context = contextWith(
    {
      root: vi.fn().mockResolvedValue(ROOT),
      runner: { run },
      clock: CLOCK,
      stdout,
      stderr,
      env: JUDGE_ENV,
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
