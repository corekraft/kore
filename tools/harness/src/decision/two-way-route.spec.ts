import { beforeEach, describe, expect, it, vi } from "vitest";
import { briefFixture } from "./brief-support.js";
import {
  checkRoute,
  type RouteDecision,
  type RouteInput,
} from "./two-way-check.js";
import { decisionRoute } from "./two-way-route.js";

// decisionRoute is the unit: the route check is mocked, so each test hands it the check's route and asserts what
// decision-two-way-check does to it (#2254, ADR 0191). The flag only ever closes path b: a two-way route turns
// one-way while it is off, and every other route stands as the check gives it.

vi.mock("./two-way-check.js", () => ({ checkRoute: vi.fn() }));

const INPUT: RouteInput = {
  brief: { brief: briefFixture() },
  matched: undefined,
  reserved: ["product-scope", "architecture"],
  verdicts: ["a verdict body"],
  issue: 2254,
  author: "decide-2254",
};
const TWO_WAY: RouteDecision = {
  route: "two-way",
  reasons: ["all four tests pass"],
};
const ONE_WAY: RouteDecision = {
  route: "one-way",
  reasons: ["a challenger escalates"],
};
const ADVISOR: RouteDecision = {
  route: "advisor",
  reasons: ["no reserved category is declared"],
};
const FLAG_OFF_REASON =
  "decision-two-way-check is off, so a two-way door routes one-way until it is activated";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkRoute).mockReturnValue(TWO_WAY);
});

describe("decisionRoute: the check it runs", () => {
  it("hands the route check the input it is given, once", () => {
    decisionRoute(INPUT, true);

    expect(checkRoute).toHaveBeenCalledTimes(1);
    expect(checkRoute).toHaveBeenCalledWith(INPUT);
  });
});

describe("decisionRoute with the two-way check on", () => {
  it("returns the check's two-way route as the route and as the audited one, with the check's reasons", () => {
    expect(decisionRoute(INPUT, true)).toStrictEqual({
      route: "two-way",
      audited: "two-way",
      reasons: ["all four tests pass"],
    });
  });

  it("returns the check's one-way route as it is", () => {
    vi.mocked(checkRoute).mockReturnValue(ONE_WAY);

    expect(decisionRoute(INPUT, true)).toStrictEqual({
      route: "one-way",
      audited: "one-way",
      reasons: ["a challenger escalates"],
    });
  });
});

describe("decisionRoute with the two-way check off", () => {
  it("routes a two-way door one-way, keeps the check's route as audited, and adds that the check is off", () => {
    expect(decisionRoute(INPUT, false)).toStrictEqual({
      route: "one-way",
      audited: "two-way",
      reasons: ["all four tests pass", FLAG_OFF_REASON],
    });
  });

  it("keeps a one-way door one-way, with no reason that names the flag", () => {
    vi.mocked(checkRoute).mockReturnValue(ONE_WAY);

    expect(decisionRoute(INPUT, false)).toStrictEqual({
      route: "one-way",
      audited: "one-way",
      reasons: ["a challenger escalates"],
    });
  });

  it("keeps a question in no reserved category with the advisor, which is not path b", () => {
    vi.mocked(checkRoute).mockReturnValue(ADVISOR);

    expect(decisionRoute(INPUT, false)).toStrictEqual({
      route: "advisor",
      audited: "advisor",
      reasons: ["no reserved category is declared"],
    });
  });
});
