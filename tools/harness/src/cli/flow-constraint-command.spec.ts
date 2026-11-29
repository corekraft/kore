import { describe, expect, it, vi } from "vitest";
import { constraintOf } from "../flow/index.js";
import { constraint } from "./flow-constraint-command.js";
import {
  END,
  OWNER_EVENTS,
  SINCE,
  contextOf,
  ledgerWith,
  ownerConstraint,
  proofConstraint,
} from "./flow-constraint-command-support.js";
import { prWaitPullsOf } from "./flow-constraint-pr-wait-reads.js";
import { prWaitLines } from "./flow-constraint-pr-wait-text.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { openLedger } from "./ledger-commands.js";

// The command reads the ledger, the idea records, the flags and GitHub, and prints what constraintOf returns: those are stubbed, so these specs test only the printing and the flags.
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

describe("flow constraint: the text report (#2166)", () => {
  it("prints the three waits with their resolved and open spans, and names the largest", async () => {
    ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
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
      ].join("\n") + "\n",
    );
  });

  it("prints each environment's proof wait on its own line, local and kore-vps apart", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(proofConstraint());
    const { context, stdout } = contextOf({ since: SINCE });
    await run(context);
    expect(stdout).toHaveBeenCalledWith(
      [
        "Flow constraint as of 2026-11-01T04:00:00.000Z, covering 2026-11-01T00:00:00.000Z to 2026-11-01T04:00:00.000Z",
        "Owner decision wait: resolved none; open none",
        "Slot wait: resolved none; open none",
        "Proof to activation (kore-vps): resolved none; open 1 span, 2.0 h",
        "  open 2026-11-01T02:00:00.000Z to 2026-11-01T04:00:00.000Z, 2.0 h",
        "Proof to activation (local): resolved none; open 1 span, 4.0 h",
        "  open 2026-11-01T00:00:00.000Z to 2026-11-01T04:00:00.000Z, 4.0 h",
        "Largest wait: Proof to activation (local), 4.0 h",
      ].join("\n") + "\n",
    );
  });

  it("names no largest wait when constraintOf finds nothing waited", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    const empty = ownerConstraint();
    vi.mocked(constraintOf).mockReturnValue({
      ...empty,
      window: [END, END],
      rows: empty.rows.map((row) => ({
        ...row,
        resolved: [],
        resolvedSeconds: 0,
        totalSeconds: 0,
      })),
      largest: null,
    });
    const { context, stdout } = contextOf({});
    await run(context);
    expect(stdout).toHaveBeenCalledWith(
      [
        "Flow constraint as of 2026-11-01T04:00:00.000Z, covering 2026-11-01T04:00:00.000Z to 2026-11-01T04:00:00.000Z",
        "Owner decision wait: resolved none; open none",
        "Slot wait: resolved none; open none",
        "Proof to activation: no proof recorded in this range",
        "Largest wait: none; nothing waited in this range",
      ].join("\n") + "\n",
    );
  });
});

describe("flow constraint: writes and refusals (#2166)", () => {
  it("writes nothing: no ledger record, no file written or appended", async () => {
    const ledger = ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const { context, writeFile, appendFile } = contextOf({ since: SINCE });
    expect(await run(context)).toBe(0);
    expect(ledger.write).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
    expect(appendFile).not.toHaveBeenCalled();
  });

  it("refuses a --since after --until, naming the swap, and reads nothing", async () => {
    const { context, stderr } = contextOf({
      since: "2026-11-02T00:00:00Z",
      until: "2026-11-01T00:00:00Z",
    });
    expect(await run(context)).toBe(2);
    expect(stderr).toHaveBeenCalledWith(
      "Invalid --since 2026-11-02T00:00:00.000Z: it is after --until 2026-11-01T00:00:00.000Z. Swap them.\n",
    );
    expect(openLedger).not.toHaveBeenCalled();
  });

  it("refuses an --as-of that is not an ISO 8601 UTC time", async () => {
    const { context, stderr } = contextOf({ "as-of": "yesterday" });
    expect(await run(context)).toBe(2);
    expect(stderr).toHaveBeenCalledWith(
      'Invalid --as-of "yesterday". Use an ISO 8601 UTC time such as 2026-01-02T03:04:05Z.\n',
    );
  });

  it("reads the proofs through the flag domain's rule with the command's own context, so --chart-lock reaches it", async () => {
    ledgerWith([]);
    const proofs = [
      {
        idea: "0012",
        flag: "kore-live",
        environment: "local",
        at: new Date(SINCE),
      },
    ];
    vi.mocked(verificationProofs).mockResolvedValue(proofs);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const { context } = contextOf({ "chart-lock": "lock.json" });
    expect(constraint.options).toHaveProperty("chart-lock", "string");
    expect(await run(context)).toBe(0);
    expect(verificationProofs).toHaveBeenCalledWith(context);
    expect(constraintOf).toHaveBeenCalledWith(
      expect.objectContaining({ proofs }),
    );
  });

  it("exits 1 with the flag domain's refusal, such as an unreadable chart lock, and prints no constraint", async () => {
    ledgerWith([]);
    vi.mocked(constraintOf).mockClear();
    vi.mocked(verificationProofs).mockResolvedValue({
      error: "Cannot read the release chart lock lock.json.",
    });
    const { context, stdout, stderr } = contextOf({}, true);
    expect(await run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      `${JSON.stringify({ error: "Cannot read the release chart lock lock.json." })}\n`,
    );
    expect(stdout).not.toHaveBeenCalled();
    expect(constraintOf).not.toHaveBeenCalled();
  });

  it("exits 1 with the ledger's own message when the ledger cannot be opened", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "No ledger here." });
    const { context, stderr } = contextOf({});
    expect(await run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith("No ledger here.\n");
  });
});

describe("flow constraint: the PR wait (#2321)", () => {
  it("reads the pull requests over the window and hands them to constraintOf", async () => {
    ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    const pull = { number: 9, createdAt: new Date(SINCE) };
    vi.mocked(prWaitPullsOf).mockResolvedValueOnce([pull]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const { context } = contextOf({ since: SINCE });
    expect(await run(context)).toBe(0);
    expect(prWaitPullsOf).toHaveBeenCalledWith(context, [0, 1]);
    expect(constraintOf).toHaveBeenCalledWith(
      expect.objectContaining({ prs: [pull] }),
    );
  });

  it("exits 1 with gh's message, and prints no constraint, when the pull requests cannot be read", async () => {
    ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockClear();
    vi.mocked(prWaitPullsOf).mockResolvedValueOnce({
      error: "gh pr list failed: exit code 1",
    });
    const { context, stdout, stderr } = contextOf({});
    expect(await run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith("gh pr list failed: exit code 1\n");
    expect(stdout).not.toHaveBeenCalled();
    expect(constraintOf).not.toHaveBeenCalled();
  });

  it("prints the PR wait's lines after the slot wait and before the proof waits", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(proofConstraint());
    vi.mocked(prWaitLines).mockReturnValueOnce([
      "PR wait: resolved none; open none",
    ]);
    const { context, stdout } = contextOf({ since: SINCE });
    await run(context);
    expect(prWaitLines).toHaveBeenCalledWith(proofConstraint().prWait);
    const text = String(stdout.mock.calls[0]?.[0]);
    expect(text.split("\n").slice(1, 4)).toEqual([
      "Owner decision wait: resolved none; open none",
      "Slot wait: resolved none; open none",
      "PR wait: resolved none; open none",
    ]);
  });

  it("carries the PR wait's figures in the JSON", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    const constraintFixture = ownerConstraint();
    vi.mocked(constraintOf).mockReturnValue(constraintFixture);
    const { context, stdout } = contextOf({ since: SINCE }, true);
    await run(context);
    const printed = JSON.parse(String(stdout.mock.calls[0]?.[0])) as {
      prWait: unknown;
    };
    expect(printed.prWait).toEqual(constraintFixture.prWait);
  });
});
