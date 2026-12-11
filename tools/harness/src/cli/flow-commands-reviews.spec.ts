import { describe, expect, it, vi } from "vitest";
import { buildReport } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { flowCommands } from "./flow-commands.js";
import {
  contextOf,
  emptyReport,
  ledgerOf,
  populatedReport,
} from "./flow-commands-support.js";

vi.mock("node:path");
vi.mock("./flow-report-proofs.js", () => ({
  reportProofsOf: vi.fn(() => Promise.resolve([])),
}));
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  buildReport: vi.fn(),
}));
vi.mock("./ledger-commands.js");
vi.mock("./flow-merge-stage.js");

const run = (context: CommandContext) => flowCommands.report?.run(context);

describe("flow report: review misses (#851)", () => {
  it("prints the passed-then-rule-break ratio and the found-violation share, each with its trailing average", async () => {
    const { context, stdout } = contextOf();
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(populatedReport());

    await run(context);
    const text = vi.mocked(stdout).mock.calls[0]?.[0] as string;

    expect(text).toContain(
      "Passed reviews later sent back for a rule break: 1 of 4 reviews (25%), trailing average 10% over the trailing 7 days (worsened)\n",
    );
    expect(text).toContain(
      "Reviews that found a violation: 2 of 4 (50%), trailing average 20% over the trailing 7 days\n",
    );
  });

  it("says there are no recorded reviews in the range, rather than a rate, when there are none", async () => {
    const { context, stdout } = contextOf();
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(emptyReport());

    await run(context);
    const text = vi.mocked(stdout).mock.calls[0]?.[0] as string;

    expect(text).toContain(
      "Reviews that found a violation: no recorded reviews in this range\n",
    );
    expect(text).not.toContain("0%");
  });

  it("carries the review miss figures in --json, unchanged", async () => {
    const { context, stdout } = contextOf({}, true);
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(populatedReport());

    await run(context);
    const json = JSON.parse(vi.mocked(stdout).mock.calls[0]?.[0] as string);

    expect(json.reviewMisses).toEqual(populatedReport().reviewMisses);
  });
});

const HANDOFF = {
  openToStart: { count: 4, p50Seconds: 30, p60Seconds: 45 },
  startToVerdict: { count: 3, p50Seconds: 60, p60Seconds: 75 },
};

describe("flow report: review hand-off (#2993)", () => {
  it("prints open to review start and review start to verdict in the text report", async () => {
    const { context, stdout } = contextOf();
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(
      emptyReport({ reviewHandoff: HANDOFF }),
    );

    await run(context);
    const text = vi.mocked(stdout).mock.calls[0]?.[0];

    expect(text).toContain(
      "Review hand-off, open to review start: 4 pull requests, p50 30s, p60 45s\n",
    );
    expect(text).toContain(
      "Review hand-off, review start to verdict: 3 pull requests, p50 60s, p60 75s\n",
    );
  });

  it("shows the two intervals in --json as reviewHandoff", async () => {
    const { context, stdout } = contextOf({}, true);
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(
      emptyReport({ reviewHandoff: HANDOFF }),
    );

    await run(context);
    const json = JSON.parse(String(vi.mocked(stdout).mock.calls[0]?.[0]));

    expect(json.reviewHandoff).toEqual(HANDOFF);
  });
});

const RE_REVIEWS = {
  delta: { reviews: 4, withFindings: 1, rate: 0.25 },
  full: { reviews: 5, withFindings: 2, rate: 0.4 },
};

describe("flow report: re-review finding rate by delta and full (#3018)", () => {
  it("prints the delta and full re-review finding rates in the text report", async () => {
    const { context, stdout } = contextOf();
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(
      emptyReport({ reReviews: RE_REVIEWS }),
    );

    await run(context);
    const text = vi.mocked(stdout).mock.calls[0]?.[0];

    expect(text).toContain(
      "Re-review finding rate, delta reviews: 1 of 4 re-reviews found violations, 25%\n",
    );
    expect(text).toContain(
      "Re-review finding rate, full reviews: 2 of 5 re-reviews found violations, 40%\n",
    );
  });

  it("shows the two rates in --json as reReviews", async () => {
    const { context, stdout } = contextOf({}, true);
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(
      emptyReport({ reReviews: RE_REVIEWS }),
    );

    await run(context);
    const json = JSON.parse(String(vi.mocked(stdout).mock.calls[0]?.[0]));

    expect(json.reReviews).toEqual(RE_REVIEWS);
  });
});
