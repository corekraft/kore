import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdeaRecord } from "../idea/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { recordOutcome, type Concluded } from "../outcome/index.js";
import { evaluateIdea, type EvaluateContext } from "./evaluate.js";
import { goalWorsening, type ReadGoal } from "./goal.js";
import { judgeChange } from "./judge.js";
import { measureChange } from "./measure.js";

vi.mock("../outcome/index.js");
vi.mock("./goal.js");
vi.mock("./judge.js");
vi.mock("./measure.js");

const RECORD = {
  number: "0099",
  path: "docs/ideas/0099-x.md",
  issue: "2208",
  harness: { metric: "ownerRoutes.owner", direction: "down", window: "14d" },
} as IdeaRecord;
const EVENTS = [
  {
    kind: "pr.merged",
    idea: "#2208",
    occurredAt: "2026-11-01T00:00:00.000Z",
    number: 2403,
  },
] as LedgerEvent[];
const NOW = new Date("2026-11-16T00:00:00.000Z");
const PAIR = {
  before: { productOutcomes: 4, ownerInterrupts: 1 },
  after: { productOutcomes: 2, ownerInterrupts: 1 },
};

const get = vi.fn();
const context = { repo: { get } } as unknown as EvaluateContext;
const goal = vi.fn<ReadGoal>();

const evaluate = (read?: ReadGoal, now = NOW) =>
  evaluateIdea(context, EVENTS, {
    ref: "99",
    now,
    threshold: 0.1,
    ...(read === undefined ? {} : { goal: read }),
  });

const written = () => vi.mocked(recordOutcome).mock.calls[0]?.[2];

beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue(RECORD);
  vi.mocked(measureChange).mockReturnValue({ before: 4, after: 2 });
  vi.mocked(judgeChange).mockReturnValue({
    result: "confirmed",
    change: -0.5,
    reason: "moved down 50%",
  });
  vi.mocked(recordOutcome).mockResolvedValue({ idea: "0099" } as Concluded);
  vi.mocked(goalWorsening).mockReturnValue([]);
  goal.mockResolvedValue(PAIR);
});

describe("evaluateIdea against the goal (#3312)", () => {
  it("records refuted when the metric moved as expected and the goal got worse", async () => {
    vi.mocked(goalWorsening).mockReturnValue([
      "product outcomes went from 4 to 2",
    ]);

    expect(await evaluate(goal)).toMatchObject({ result: "refuted" });

    expect(goal).toHaveBeenCalledWith(new Date("2026-11-01T00:00:00.000Z"), 14);
    expect(goalWorsening).toHaveBeenCalledWith(PAIR.before, PAIR.after, 0.1);
    expect(written()?.result).toBe("refuted");
    expect(written()?.summary).toContain(
      "The goal got worse: product outcomes went from 4 to 2.",
    );
  });

  it("keeps the metric's result when the goal did not get worse", async () => {
    expect(await evaluate(goal)).toMatchObject({ result: "confirmed" });
  });

  it("says why the goal was not judged and keeps the metric's result", async () => {
    goal.mockResolvedValue({ unjudged: "the window is too long" });

    expect(await evaluate(goal)).toMatchObject({ result: "confirmed" });

    expect(goalWorsening).not.toHaveBeenCalled();
    expect(written()?.summary).toContain(
      "The goal was not judged: the window is too long.",
    );
  });

  it("says nothing of the goal when no goal reader is given", async () => {
    await evaluate();

    expect(written()?.summary).not.toContain("goal");
  });

  it("changes nothing when the reader finds the flag off", async () => {
    goal.mockResolvedValue(undefined);

    expect(await evaluate(goal)).toMatchObject({ result: "confirmed" });

    expect(goalWorsening).not.toHaveBeenCalled();
    expect(written()?.summary).not.toContain("goal");
  });

  it("reads no goal inside the window", async () => {
    await evaluate(goal, new Date("2026-11-02T00:00:00.000Z"));

    expect(goal).not.toHaveBeenCalled();
  });
});
