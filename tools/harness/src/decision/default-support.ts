import { vi } from "vitest";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { RunResult, Runner } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { editLabels } from "./answer-hold-apply.js";
import { isPostedDefault, renderDefaultComment } from "./default-comment.js";
import { decideDefault } from "./default-rule.js";
import type { DefaultLedger, DefaultRun, DueDecision } from "./default.js";

export const target = { repo: "corekraft/kore", cwd: "/repo" };
export const env = { KORE_ROLE: "main" };
export const OK: RunResult = {
  code: 0,
  stdout: "https://example.test/c/1\n",
  stderr: "",
};

export const calls: string[] = [];

export function runnerWith(
  fail?: (args: readonly string[]) => RunResult | undefined,
): Runner {
  return {
    run: vi.fn(async (command: string, args: readonly string[]) => {
      calls.push(`${command} ${args.join(" ")}`);
      return fail?.(args) ?? OK;
    }),
  };
}

type Written = { ok: true } | { ok: false; message: string };

export function ledgerHolding(
  recorded: boolean,
  record: Written = { ok: true },
  held = false,
  hold: Written = { ok: true },
): DefaultLedger {
  return {
    recorded: vi.fn(async () => recorded),
    record: vi.fn(async (event) => {
      calls.push(`record ${event.number} wouldDefault=${event.wouldDefault}`);
      return record;
    }),
    held: vi.fn(async () => held),
    hold: vi.fn(async (event) => {
      calls.push(`hold ${event.number} money-screen`);
      return hold;
    }),
  };
}

export const rule: DueDecision["rule"] = {
  issue: 5,
  now: "2026-12-02T00:00:00.000Z",
  postedAt: "2026-12-01T00:00:00.000Z",
  body: "",
  brief: undefined,
  paused: false,
  comments: [],
  matched: undefined,
  reserved: [],
  verdicts: [],
  author: "writer",
};

export function decision(overrides: Partial<DueDecision> = {}): DueDecision {
  return { rule, posted: [], graph: [], ...overrides };
}

export const audit: DefaultRun = {
  defaultOn: false,
  off: "decision-default-on-silence",
  twoWayOn: false,
  env,
};
export const acting: DefaultRun = { defaultOn: true, twoWayOn: true, env };

export function resetCollaborators(): void {
  calls.length = 0;
  vi.resetAllMocks();
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `signed(${command}): ${body}`,
  }));
  vi.mocked(renderDefaultComment).mockImplementation(
    (comment) => `rendered ${comment.kind}`,
  );
  vi.mocked(isPostedDefault).mockReturnValue(false);
  vi.mocked(decideDefault).mockReturnValue({
    outcome: "default",
    option: "A",
    reasons: [],
  });
  vi.mocked(unblockInputOf).mockReturnValue({ edges: [], open: new Set() });
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set([12, 11]),
    ready: new Set([11]),
  });
  vi.mocked(editLabels).mockImplementation(
    async (_runner, _target, issue, add) => {
      calls.push(`labels ${issue} +${add.join(",")}`);
      return undefined;
    },
  );
}
