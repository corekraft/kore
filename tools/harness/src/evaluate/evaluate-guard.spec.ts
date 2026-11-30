// evaluateIdea for a harness idea with a guard metric and no tier change (#2406): the outcome
// summary prints the guard's figures beside the primary metric's, and the primary alone decides.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdeaRecord } from "../idea/index.js";
import type { Concluded } from "../outcome/index.js";
import { recordOutcome } from "../outcome/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { evaluateIdea, type EvaluateContext } from "./evaluate.js";
import { judgeChange } from "./judge.js";
import { measureChange } from "./measure.js";
import { judgeTier } from "./tier.js";

vi.mock("../outcome/index.js");
vi.mock("./judge.js");
vi.mock("./measure.js");
vi.mock("./tier.js");

const PRIMARY = "evidenceAudit.falseRefusals";
const GUARD = "evidenceAudit.wouldPassMissing";
const RECORD = {
  number: "0099",
  path: "docs/ideas/0099-judge-evidence.md",
  issue: "2208",
  harness: {
    metric: PRIMARY,
    direction: "down",
    window: "7d",
    guardMetric: GUARD,
  },
} as IdeaRecord;
const EVENTS = [
  {
    kind: "pr.merged",
    idea: "#2208",
    occurredAt: "2026-11-01T00:00:00.000Z",
    number: 2403,
  },
] as LedgerEvent[];
const INPUT = {
  ref: "99",
  now: new Date("2026-11-08T00:00:00.000Z"),
  threshold: 0.1,
};
const JUDGEMENT = {
  result: "confirmed" as const,
  change: -0.5,
  reason: "fell 50%",
};

function context(record: IdeaRecord = RECORD) {
  return {
    repo: { get: vi.fn(() => Promise.resolve(record)) },
    runner: { run: vi.fn() },
  } as unknown as EvaluateContext;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(measureChange).mockImplementation((_events, { metric }) =>
    metric === PRIMARY ? { before: 4, after: 2 } : { before: 4, after: 0 },
  );
  vi.mocked(judgeChange).mockReturnValue(JUDGEMENT);
  vi.mocked(recordOutcome).mockResolvedValue({ idea: "0099" } as Concluded);
});

describe("evaluateIdea for a harness idea with a guard metric (#2406)", () => {
  it("measures the guard metric over the same windows as the primary", async () => {
    await evaluateIdea(context(), EVENTS, INPUT);

    const at = new Date("2026-11-01T00:00:00.000Z");
    expect(vi.mocked(measureChange).mock.calls.map((c) => c[1])).toEqual([
      { metric: PRIMARY, changedAt: at, windowDays: 7 },
      { metric: GUARD, changedAt: at, windowDays: 7 },
    ]);
  });

  it("prints the guard's figures beside the primary's in the outcome summary", async () => {
    await evaluateIdea(context(), EVENTS, INPUT);

    expect(vi.mocked(recordOutcome).mock.calls[0]?.[2]).toEqual({
      kind: "experiment",
      source: "comparison",
      result: "confirmed",
      evidence: `ledger flow metrics ${PRIMARY} and guard ${GUARD}: 7d before 2026-11-01T00:00:00.000Z against the 7d after`,
      summary: `${PRIMARY} went from 4 to 2 (expected down, noise threshold 10%): fell 50%. Guard metric ${GUARD} went from 4 to 0.`,
    });
  });

  it("keeps the primary's result, judged on the primary alone, and never the tier judgement", async () => {
    const done = await evaluateIdea(context(), EVENTS, INPUT);

    expect(judgeChange).toHaveBeenCalledTimes(1);
    expect(judgeChange).toHaveBeenCalledWith({
      direction: "down",
      before: 4,
      after: 2,
      threshold: 0.1,
    });
    expect(judgeTier).not.toHaveBeenCalled();
    expect(done).toMatchObject({
      status: "recorded",
      result: "confirmed",
      guard: { metric: GUARD, before: 4, after: 0 },
    });
  });

  it("prints no guard for a harness idea that declares none, as before", async () => {
    const { guardMetric: _none, ...harness } = RECORD.harness ?? {
      metric: PRIMARY,
      direction: "down" as const,
      window: "7d",
    };

    const done = await evaluateIdea(
      context({ ...RECORD, harness } as IdeaRecord),
      EVENTS,
      INPUT,
    );

    expect(measureChange).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveProperty("guard");
    expect(vi.mocked(recordOutcome).mock.calls[0]?.[2].summary).toBe(
      `${PRIMARY} went from 4 to 2 (expected down, noise threshold 10%): fell 50%.`,
    );
  });
});
