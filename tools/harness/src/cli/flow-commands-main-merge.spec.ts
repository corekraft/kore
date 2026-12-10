import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import { buildReport, DEFAULT_COST, type FlowReport } from "../flow/index.js";
import { mainMergeCheck, VERDICT_CARRY_FLAG } from "../judge/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { mainMergeReport } from "./flow-commands-merged-sessions.js";
import { contextOf, emptyReport, NOW } from "./flow-commands-support.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  buildReport: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  mainMergeCheck: vi.fn(),
}));

const SPLIT = new Date(100_000);
const BASE = { asOf: NOW, minCompletedIdeas: 5, cost: DEFAULT_COST };
const OPTIONS = { ...BASE, splitAt: SPLIT };

function review(
  seconds: number,
  number: number,
  label: string,
  findings?: number,
): LedgerEvent {
  const at = new Date(seconds * 1000).toISOString();
  return {
    schema: 1,
    id: `${number}-${seconds}-${label}`,
    source: "claude",
    kind: "review.run",
    occurredAt: at,
    recordedAt: at,
    number,
    label,
    ...(findings === undefined ? {} : { findings }),
  } satisfies LedgerEvent;
}

const EVENTS: LedgerEvent[] = [
  review(1, 1, "started:aaaaaaaa"),
  review(10, 1, "posted:aaaaaaaa", 1),
  review(20, 1, "started:bbbbbbbb"),
  review(200, 1, "started:cccccccc"),
];

function verdictCarryFlag(on: boolean) {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features: { [VERDICT_CARRY_FLAG]: on },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(buildReport).mockReturnValue(emptyReport());
});

describe("mainMergeReport: the main-merge figures only with a split time and the verdict-carry flag on", () => {
  it("adds nothing when no split time is given, or when the flag is off", async () => {
    const { context } = contextOf();
    verdictCarryFlag(false);

    expect(await mainMergeReport(context, EVENTS, BASE)).toEqual({});
    expect(await mainMergeReport(context, EVENTS, OPTIONS)).toEqual({});
    expect(mainMergeCheck).not.toHaveBeenCalled();
  });

  it("counts the re-reviews that the check reads as a merge of main alone on the side each starts in", async () => {
    const { context } = contextOf();
    verdictCarryFlag(true);
    vi.mocked(mainMergeCheck).mockResolvedValue(
      async (_earlier, head) => head === "bbbbbbbb",
    );

    const report = await mainMergeReport(context, EVENTS, OPTIONS);

    expect(report.mainMerge?.at).toBe(SPLIT.toISOString());
    expect(report.mainMerge?.before).toMatchObject({
      reReviews: 1,
      afterMainMerge: 1,
    });
    expect(report.mainMerge?.after).toMatchObject({
      reReviews: 1,
      afterMainMerge: 0,
    });
  });

  it("reads the merge-stage wait of each side from the flow report", async () => {
    const { context } = contextOf();
    verdictCarryFlag(true);
    vi.mocked(mainMergeCheck).mockResolvedValue(async () => false);
    vi.mocked(buildReport).mockImplementation(
      (_events, options) =>
        ({
          ...emptyReport(),
          stages: [
            {
              stage: "merge",
              waitingSeconds: options.until === undefined ? 90 : 40,
            },
          ],
        }) as unknown as FlowReport,
    );

    const report = await mainMergeReport(context, EVENTS, OPTIONS);

    expect(report.mainMerge?.before.mergeStageWaitSeconds).toBe(40);
    expect(report.mainMerge?.after.mergeStageWaitSeconds).toBe(90);
  });
});
