import { vi } from "vitest";
import type { AdvisorPorts, SessionState } from "./advisor-run.js";
import type { DefaultResult, DueDecision } from "./default.js";

export const NOW = "2026-12-08T03:00:00.000Z";
export const EARLIER = "2026-12-08T02:30:00.000Z";
export const LATER = "2026-12-08T03:00:30.000Z";
export const ADVISE = "advise-12-abcdef";
export const CHALLENGE = "chal-12-abcdef-sonnet";
export const SONNET = "claude-sonnet-5-5";

export const due = (
  issue = 12,
  posted: readonly string[] = [],
  rule: Partial<DueDecision["rule"]> = {},
): DueDecision => ({
  rule: {
    issue,
    now: NOW,
    postedAt: EARLIER,
    body: "body",
    brief: { brief: { category: "architecture" } } as never,
    paused: false,
    comments: [],
    matched: undefined,
    reserved: [],
    verdicts: [],
    author: "writer",
    ...rule,
  },
  posted,
  graph: [],
});

export const result = (
  action: DefaultResult["action"] = "advisor",
  issue = 12,
): DefaultResult => ({ issue, action, reasons: [] });

export function portsWith(states: Record<string, SessionState> = {}) {
  return {
    sweep: vi.fn<AdvisorPorts["sweep"]>(async () => undefined),
    refusal: vi.fn<AdvisorPorts["refusal"]>(async () => undefined),
    state: vi.fn<AdvisorPorts["state"]>(
      async (name) => states[name] ?? { kind: "none" },
    ),
    start: vi.fn<AdvisorPorts["start"]>(async () => undefined),
    comment: vi.fn<AdvisorPorts["comment"]>(async () => undefined),
    label: vi.fn<AdvisorPorts["label"]>(async () => undefined),
    record: vi.fn<AdvisorPorts["record"]>(async () => undefined),
    close: vi.fn<AdvisorPorts["close"]>(async () => undefined),
  };
}

export const ended = (
  outcome: "done" | "blocked" | "failed",
  at = EARLIER,
): SessionState => ({ kind: "ended", outcome, at, summary: "why it ended" });
