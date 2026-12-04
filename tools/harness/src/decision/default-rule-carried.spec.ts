import { beforeEach, describe, expect, it, vi } from "vitest";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import { briefDigest, parseVerdict } from "./markers.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("../ledger/index.js", () => ({ classifyDecisionReply: vi.fn() }));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
}));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));

const ISSUE = 2263;

function input(overrides: Partial<DefaultInput> = {}): DefaultInput {
  return {
    issue: ISSUE,
    now: "2026-11-30T10:00:01.000Z",
    postedAt: "2026-11-29T10:00:00.000Z",
    body: "brief body",
    brief: {
      brief: { default: { kind: "dated", option: "A", date: "2026-11-20" } },
    } as DefaultInput["brief"],
    paused: false,
    comments: [],
    matched: undefined,
    reserved: ["architecture"],
    verdicts: [],
    author: "decide-2263",
    twoWayOn: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(briefDigest).mockReturnValue("current");
  vi.mocked(decisionRoute).mockReturnValue({
    route: "two-way",
    audited: "two-way",
    reasons: [],
  });
});

describe("a round carried to a brief", () => {
  it("is what the due decision is rechecked on, naming the brief it was given on", () => {
    const carried = { from: 9, verdicts: ["carried verdict"] };

    const outcome = decideDefault(input({ carried }));

    expect(outcome.outcome).toBe("default");
    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        verdicts: ["carried verdict"],
        carriedFrom: 9,
        issue: ISSUE,
      }),
      true,
    );
  });

  it("never says its verdicts no longer cover the brief", () => {
    vi.mocked(parseVerdict).mockReturnValue({
      verdict: { brief: ISSUE, digest: "old" },
    } as ReturnType<typeof parseVerdict>);
    vi.mocked(decisionRoute).mockReturnValue({
      route: "one-way",
      audited: "one-way",
      reasons: ["a challenger says one-way"],
    });

    const outcome = decideDefault(
      input({
        verdicts: ["stale verdict"],
        carried: { from: ISSUE, verdicts: ["stale verdict"] },
      }),
    );

    expect(outcome.reasons).toEqual(["a challenger says one-way"]);
  });
});
