import { describe, expect, it, vi } from "vitest";
import { constraintOf, type Constraint, type WaitRow } from "../flow/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { constraint } from "./flow-constraint-command.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { openLedger } from "./ledger-commands.js";

// The command reads the ledger and the idea records, and prints what constraintOf returns: those are stubbed, so these specs test only the printing and the flags.
vi.mock("./ledger-commands.js");
vi.mock("./flow-constraint-proofs.js");
vi.mock("../flow/index.js", () => ({ constraintOf: vi.fn() }));

const ROOT = "/repo";
const ASOF = "2026-11-01T04:00:00Z";
const SINCE = "2026-11-01T00:00:00Z";
const HOUR = 3_600_000;
const T0 = Date.parse(SINCE);
const END = Date.parse(ASOF);

/** A ledger event that the command hands on to constraintOf, unread. */
const OWNER_EVENTS = [
  {
    schema: 1,
    id: "issue.labelled:7",
    source: "github",
    kind: "issue.labelled",
    occurredAt: SINCE,
    recordedAt: SINCE,
    number: 7,
    label: "needs-info",
  },
] as LedgerEvent[];

/** The command's context with the fakes it reads, every write spied on. */
function contextOf(
  options: Record<string, string | boolean> = {},
  json = false,
) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const writeFile = vi.fn();
  const appendFile = vi.fn();
  const context = contextWith(
    {
      clock: { now: () => new Date(ASOF) },
      root: vi.fn().mockResolvedValue(ROOT),
      fs: { exists: vi.fn(), readFile: vi.fn(), writeFile, appendFile },
      stdout,
      stderr,
    },
    { "as-of": ASOF, ...options },
    json,
  );
  return { context, stdout, stderr, writeFile, appendFile };
}

/** A ledger that lists these events, and the write spy it would record through. */
function ledgerWith(events: LedgerEvent[]) {
  const fake = fakeLedger(events);
  vi.mocked(openLedger).mockResolvedValue({ ledger: fake.ledger });
  return fake;
}

/** A wait with nothing waited in it. */
const idle = (wait: WaitRow["wait"]): WaitRow => ({
  wait,
  resolved: [],
  open: [],
  resolvedSeconds: 0,
  openSeconds: 0,
  totalSeconds: 0,
});

/** constraintOf returns this constraint: the owner wait resolved for three hours, the slot wait idle. */
function ownerConstraint(): Constraint {
  const owner: WaitRow = {
    wait: "owner-decision",
    resolved: [[T0, T0 + 3 * HOUR]],
    open: [],
    resolvedSeconds: 10800,
    openSeconds: 0,
    totalSeconds: 10800,
  };
  const slot = idle("slot");
  return {
    asOf: new Date(END),
    window: [T0, END],
    rows: [owner, slot],
    largest: owner,
  };
}

/** constraintOf returns this constraint: the proof wait open in two environments, local the larger. */
function proofConstraint(): Constraint {
  const slot = idle("slot");
  const owner = idle("owner-decision");
  const kore: WaitRow = {
    wait: "proof-activation",
    environment: "kore-vps",
    resolved: [],
    open: [[T0 + 2 * HOUR, END]],
    resolvedSeconds: 0,
    openSeconds: 2 * 3600,
    totalSeconds: 2 * 3600,
  };
  const local: WaitRow = {
    wait: "proof-activation",
    environment: "local",
    resolved: [],
    open: [[T0, END]],
    resolvedSeconds: 0,
    openSeconds: 4 * 3600,
    totalSeconds: 4 * 3600,
  };
  return {
    asOf: new Date(END),
    window: [T0, END],
    rows: [owner, slot, kore, local],
    largest: local,
  };
}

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

describe("flow constraint: --json, writes and refusals (#2166)", () => {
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
      skippedLines: 0,
    });
  });

  it("hands constraintOf the ledger's events, the idea proofs and the flags", async () => {
    ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
    vi.mocked(constraintOf).mockReturnValue(ownerConstraint());
    const { context } = contextOf({ since: SINCE });
    await run(context);
    expect(constraintOf).toHaveBeenCalledWith({
      events: OWNER_EVENTS,
      proofs: [],
      asOf: new Date(ASOF),
      since: new Date(SINCE),
    });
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
