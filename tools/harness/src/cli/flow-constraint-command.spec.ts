import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import type { ProofStart } from "../flow/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { constraint } from "./flow-constraint-command.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("./ledger-commands.js");
vi.mock("./flow-constraint-proofs.js");

const ROOT = "/repo";
const ASOF = "2026-11-01T04:00:00Z";
const SINCE = "2026-11-01T00:00:00Z";

/** A ledger event at a time, with the fields the three waits read. */
function event(
  kind: LedgerEvent["kind"],
  occurredAt: string,
  extra: Partial<LedgerEvent> = {},
): LedgerEvent {
  return {
    schema: 1,
    id: `${kind}:${occurredAt}`,
    source: "github",
    kind,
    occurredAt,
    recordedAt: occurredAt,
    ...extra,
  } as LedgerEvent;
}

/** The owner-wait label added at 00:00 and removed at 03:00: one resolved span of three hours. */
const OWNER_EVENTS = [
  event("issue.labelled", "2026-11-01T00:00:00.000Z", {
    number: 7,
    label: "needs-info",
  }),
  event("issue.unlabelled", "2026-11-01T03:00:00.000Z", {
    number: 7,
    label: "needs-info",
  }),
];

/** A proof for a flag in an environment, recorded at a time. */
const proof = (environment: string, at: string): ProofStart => ({
  idea: "0012",
  flag: "kore-live",
  environment,
  at: new Date(at),
});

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

const run = (context: ReturnType<typeof contextOf>["context"]) =>
  constraint.run(context);

describe("flow constraint: the text report (#2166)", () => {
  it("prints the three waits with their resolved and open spans, and names the largest", async () => {
    ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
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
    vi.mocked(verificationProofs).mockResolvedValue([
      proof("local", "2026-11-01T00:00:00Z"),
      proof("kore-vps", "2026-11-01T02:00:00Z"),
    ]);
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

  it("names no largest wait when nothing waited in the range", async () => {
    ledgerWith([]);
    vi.mocked(verificationProofs).mockResolvedValue([]);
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
});

describe("flow constraint: writes and refusals (#2166)", () => {
  it("writes nothing: no ledger record, no file written or appended", async () => {
    const ledger = ledgerWith(OWNER_EVENTS);
    vi.mocked(verificationProofs).mockResolvedValue([]);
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

  it("exits 1 with the ledger's own message when the ledger cannot be opened", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "No ledger here." });
    const { context, stderr } = contextOf({});
    expect(await run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith("No ledger here.\n");
  });
});
