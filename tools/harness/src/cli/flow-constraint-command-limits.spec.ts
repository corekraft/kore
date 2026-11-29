import { beforeEach, describe, expect, it, vi } from "vitest";
import { constraintOf } from "../flow/index.js";
import { constraint } from "./flow-constraint-command.js";
import {
  ASOF,
  IDLE_PR,
  LIMITS,
  OWNER_EVENTS,
  SHARES,
  SINCE,
  WIP,
  contextOf,
  ledgerWith,
  ownerConstraint,
} from "./flow-constraint-command-support.js";
import { limitReadsOf } from "./flow-constraint-limit-reads.js";
import { limitLines } from "./flow-constraint-limits-text.js";
import { verificationProofs } from "./flow-constraint-proofs.js";

// The command's JSON and its flow limits (#2167). The readers, the limit lines and constraintOf are stubbed, so these specs test only what the command hands on and prints.
vi.mock("./ledger-commands.js");
vi.mock("./flow-constraint-proofs.js");
vi.mock("./flow-constraint-limit-reads.js", () => ({
  limitReadsOf: vi.fn(() => Promise.resolve({ flags: [], pulls: [] })),
}));
vi.mock("./flow-constraint-limits-text.js", () => ({
  limitLines: vi.fn(() => []),
}));
vi.mock("./flow-constraint-shares-text.js", () => ({
  shareLines: vi.fn(() => []),
}));
vi.mock("./flow-commands.js", () => ({
  loadCost: vi.fn(() => Promise.resolve({ cost: {} })),
}));
vi.mock("./flow-constraint-pr-wait-reads.js", () => ({
  prWaitPullsOf: vi.fn(() => Promise.resolve([])),
}));
vi.mock("./flow-constraint-pr-wait-text.js", () => ({
  prWaitLines: vi.fn(() => []),
}));
vi.mock("../flow/index.js", () => ({
  constraintOf: vi.fn(),
  constraintWindowOf: vi.fn(() => [0, 1]),
}));

const run = (context: ReturnType<typeof contextOf>["context"]) =>
  constraint.run(context);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("flow constraint: --json gives the same figures (#2166)", () => {
  it("gives the same figures as structured output, as one object on stdout", async () => {
    ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const { context, stdout } = contextOf({ since: SINCE }, true);
    expect(await run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(stdout.mock.calls[0]?.[0]))).toEqual({
      asOf: "2026-11-01T04:00:00.000Z",
      window: {
        from: "2026-11-01T00:00:00.000Z",
        to: "2026-11-01T04:00:00.000Z",
      },
      rows: [
        {
          wait: "owner-decision",
          resolved: [
            {
              from: "2026-11-01T00:00:00.000Z",
              to: "2026-11-01T03:00:00.000Z",
              seconds: 10800,
            },
          ],
          open: [],
          resolvedSeconds: 10800,
          openSeconds: 0,
          totalSeconds: 10800,
        },
        {
          wait: "slot",
          resolved: [],
          open: [],
          resolvedSeconds: 0,
          openSeconds: 0,
          totalSeconds: 0,
        },
      ],
      largest: { wait: "owner-decision", totalSeconds: 10800 },
      prWait: IDLE_PR,
      limits: LIMITS,
      wip: WIP,
      sendBacksPerMergedChange: SHARES.sendBacksPerMergedChange,
      hostPressure: SHARES.hostPressure,
      skippedLines: 0,
    });
  });

  it("hands constraintOf the ledger's events, the idea proofs, the pull requests and the flags", async () => {
    ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const { context } = contextOf({ since: SINCE });
    await run(context);
    expect(constraintOf).toHaveBeenCalledWith({
      events: OWNER_EVENTS,
      proofs: [],
      pulls: [],
      flags: [],
      cost: {},
      prs: [],
      asOf: new Date(ASOF),
      since: new Date(SINCE),
    });
  });
});

describe("flow constraint: the flow limits (#2167)", () => {
  it("prints the WIP lines after the largest wait, from the limit lines of the constraint", async () => {
    ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    vi.mocked(limitLines).mockReturnValueOnce([
      "WIP against the flow limits:",
      "Approved but unlanded pull requests: 0 of 4, below the limit",
    ]);
    const { context, stdout } = contextOf({ since: SINCE });
    expect(await run(context)).toBe(0);
    expect(limitLines).toHaveBeenCalledWith(LIMITS, WIP);
    expect(stdout).toHaveBeenCalledWith(
      [
        "Flow constraint as of 2026-11-01T04:00:00.000Z, covering 2026-11-01T00:00:00.000Z to 2026-11-01T04:00:00.000Z",
        "Owner decision wait: resolved 1 span, 3.0 h; open none",
        "  resolved 2026-11-01T00:00:00.000Z to 2026-11-01T03:00:00.000Z, 3.0 h",
        "Slot wait: resolved none; open none",
        "Proof to activation: no proof recorded in this range",
        "Largest wait: Owner decision wait, 3.0 h",
        "WIP against the flow limits:",
        "Approved but unlanded pull requests: 0 of 4, below the limit",
      ].join("\n") + "\n",
    );
  });

  it("reads the flags and the pull requests as of the as-of time, and hands them to constraintOf", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const flags = [{ flag: "alpha", on: false }];
    const pulls = [
      { number: 3, createdAt: new Date(SINCE), issueLabels: [], reviews: [] },
    ];
    vi.mocked(limitReadsOf).mockResolvedValueOnce({ flags, pulls });
    const { context } = contextOf({});
    expect(await run(context)).toBe(0);
    expect(limitReadsOf).toHaveBeenCalledWith(context, new Date(ASOF));
    expect(constraintOf).toHaveBeenCalledWith(
      expect.objectContaining({ pulls, flags }),
    );
  });

  it("exits 1 with the reader's refusal, and prints no constraint", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(limitReadsOf).mockResolvedValueOnce({
      error: "gh pr list failed.",
    });
    const { context, stdout, stderr } = contextOf({});
    expect(await run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith("gh pr list failed.\n");
    expect(stdout).not.toHaveBeenCalled();
    expect(constraintOf).not.toHaveBeenCalled();
  });
});
