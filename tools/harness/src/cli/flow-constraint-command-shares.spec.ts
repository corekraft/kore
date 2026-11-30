import { describe, expect, it, vi } from "vitest";
import { constraintOf, DEFAULT_COST } from "../flow/index.js";
import { constraint } from "./flow-constraint-command.js";
import {
  SHARES,
  SINCE,
  contextOf,
  ledgerWith,
  ownerConstraint,
} from "./flow-constraint-command-support.js";
import { loadCost } from "./flow-commands.js";
import { shareLines } from "./flow-constraint-shares-text.js";
import { verificationProofs } from "./flow-constraint-proofs.js";

// The command reads the ledger, the proofs, the limit reads and the cost settings, and prints what constraintOf returns: all of them, and the line formatters, are stubbed, so these specs test only where the share and load lines go, and what the command hands on.
vi.mock("./ledger-commands.js");
vi.mock("./flow-constraint-proofs.js");
vi.mock("./flow-constraint-limit-reads.js", () => ({
  limitReadsOf: vi.fn(() => Promise.resolve({ flags: [], pulls: [] })),
}));
vi.mock("./flow-constraint-limits-text.js", () => ({
  limitLines: vi.fn(() => ["WIP LINE"]),
}));
vi.mock("./flow-constraint-shares-text.js", () => ({
  shareLines: vi.fn(() => ["SHARE LINE"]),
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
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  constraintOf: vi.fn(),
  constraintWindowOf: vi.fn(() => [0, 1]),
}));

const run = (context: ReturnType<typeof contextOf>["context"]) =>
  constraint.run(context);

describe("flow constraint: the send-back share and host load lines (#2169)", () => {
  it("prints the share and load lines after the largest wait, and before the WIP lines", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    vi.mocked(shareLines).mockReturnValue(["SHARE A", "SHARE B"]);
    const { context, stdout } = contextOf({ since: SINCE });
    expect(await run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      [
        "Flow constraint as of 2026-11-01T04:00:00.000Z, covering 2026-11-01T00:00:00.000Z to 2026-11-01T04:00:00.000Z",
        "Owner decision wait: resolved 1 span, 3.0 h; open none",
        "  resolved 2026-11-01T00:00:00.000Z to 2026-11-01T03:00:00.000Z, 3.0 h",
        "Slot wait: resolved none; open none",
        "Proof to activation: no proof recorded in this range",
        "Largest wait: Owner decision wait, 3.0 h",
        "SHARE A",
        "SHARE B",
        "WIP LINE",
      ].join("\n") + "\n",
    );
  });

  it("hands shareLines the constraint's send-back figure and host pressure, as constraintOf returns them", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const { context } = contextOf({ since: SINCE });
    await run(context);
    expect(shareLines).toHaveBeenCalledWith(
      expect.objectContaining({
        sendBacksPerMergedChange: SHARES.sendBacksPerMergedChange,
        hostPressure: SHARES.hostPressure,
      }),
    );
  });
});

describe("flow constraint: the cost settings the send-back share reads (#2169)", () => {
  it("hands constraintOf the configured cost settings, so the minimum merged changes is the report's", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(loadCost).mockResolvedValueOnce({
      cost: { ...DEFAULT_COST, minMergedChanges: 3 },
    });
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const { context } = contextOf({ since: SINCE });
    expect(await run(context)).toBe(0);
    expect(constraintOf).toHaveBeenCalledWith(
      expect.objectContaining({
        cost: { ...DEFAULT_COST, minMergedChanges: 3 },
      }),
    );
  });

  it("exits 1 with the config's refusal, and prints no constraint", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockClear();
    vi.mocked(loadCost).mockResolvedValueOnce({
      error: "harness.config.json: minMergedChanges must be a whole number.",
    });
    const { context, stdout, stderr } = contextOf({ since: SINCE });
    expect(await run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "harness.config.json: minMergedChanges must be a whole number.\n",
    );
    expect(stdout).not.toHaveBeenCalled();
    expect(constraintOf).not.toHaveBeenCalled();
  });
});

describe("flow constraint: --json carries the send-back share and host load (#2169)", () => {
  it("prints the constraint's send-back figure and host pressure as structured output", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const { context, stdout } = contextOf({ since: SINCE }, true);
    expect(await run(context)).toBe(0);
    const printed = JSON.parse(String(stdout.mock.calls[0]?.[0]));
    expect(printed.sendBacksPerMergedChange).toEqual(
      SHARES.sendBacksPerMergedChange,
    );
    expect(printed.hostPressure).toEqual(SHARES.hostPressure);
  });
});
