import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { fakeLedger } from "./command-support.js";
import type { FactoryBudget } from "./queue-factory-budget.js";
import {
  recordFactoryBudget,
  recordFactoryBudgetFor,
} from "./queue-factory-apply.js";
import { openLedger } from "./ledger-commands.js";
import { QueueError } from "./queue-error.js";
import type { CommandContext } from "../runtime/index.js";

vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));

const AT = "2026-01-02T03:04:05.000Z";

function budget(overrides: Partial<FactoryBudget> = {}): FactoryBudget {
  return {
    mode: "audit",
    inFlight: 5,
    factory: 3,
    share: 0.6,
    limit: 0.5,
    kept: [],
    refused: [],
    ...overrides,
  };
}

const READY = [{ number: 11 }, { number: 12 }];

function run(
  events: Partial<LedgerEvent>[],
  value: FactoryBudget,
  ready: readonly { number: number }[] = READY,
) {
  const fake = fakeLedger(events);
  return recordFactoryBudget(fake.ledger, AT, value, ready).then(() =>
    fake.write.mock.calls.map((call) => call[0]),
  );
}

const WRITER: Partial<LedgerEvent> = {
  kind: "session.launch",
  role: "writer",
  id: "launch-1",
  occurredAt: "2026-01-02T02:00:00.000Z",
};

describe("recordFactoryBudget warns once per refused ticket in each window", () => {
  it("writes a guard.audit labelled factory-budget with the refused ticket, in the window of the latest writer launch", async () => {
    const written = await run([WRITER], budget({ refused: [11] }));

    expect(written).toContainEqual({
      source: "terminal",
      kind: "guard.audit",
      occurredAt: AT,
      label: "factory-budget",
      number: 11,
      id: "factory-budget:11:launch-1",
    });
  });

  it("uses the start window when no writer has launched yet", async () => {
    const written = await run([], budget({ refused: [11] }));

    expect(written).toContainEqual(
      expect.objectContaining({ id: "factory-budget:11:start" }),
    );
  });

  it("writes nothing again on a rerun in the same window, because the newest result is that warning", async () => {
    const written = await run(
      [
        WRITER,
        {
          kind: "guard.audit",
          label: "factory-budget",
          number: 11,
          id: "factory-budget:11:launch-1",
        },
      ],
      budget({ refused: [11] }),
      [],
    );

    expect(written).toEqual([]);
  });

  it("writes a new warning once a later writer launch opens a new window", async () => {
    const written = await run(
      [
        WRITER,
        {
          kind: "guard.audit",
          label: "factory-budget",
          number: 11,
          id: "factory-budget:11:launch-1",
        },
        { ...WRITER, id: "launch-2", occurredAt: "2026-01-02T02:30:00.000Z" },
      ],
      budget({ refused: [11] }),
      [],
    );

    expect(written).toContainEqual(
      expect.objectContaining({ id: "factory-budget:11:launch-2" }),
    );
  });

  it("does not open a window at a launch that is not a writer's", async () => {
    const written = await run(
      [{ ...WRITER, role: "researcher", id: "launch-9" }],
      budget({ refused: [11] }),
    );

    expect(written).toContainEqual(
      expect.objectContaining({ id: "factory-budget:11:start" }),
    );
  });
});

describe("recordFactoryBudget writes the pass for each ready ticket it did not refuse", () => {
  it("writes a guard.pass for a ready ticket that is not refused", async () => {
    const written = await run([WRITER], budget({ refused: [11] }));

    expect(written).toContainEqual({
      source: "terminal",
      kind: "guard.pass",
      occurredAt: AT,
      label: "factory-budget",
      number: 12,
    });
    expect(written).not.toContainEqual(
      expect.objectContaining({ kind: "guard.pass", number: 11 }),
    );
  });

  it("writes no pass again while the newest result for the ticket is already a pass", async () => {
    const written = await run(
      [{ kind: "guard.pass", label: "factory-budget", number: 12 }],
      budget({ refused: [] }),
    );

    expect(written).not.toContainEqual(
      expect.objectContaining({ kind: "guard.pass", number: 12 }),
    );
  });

  it("writes the pass again once a refusal is the newest result for the ticket", async () => {
    const written = await run(
      [
        { kind: "guard.pass", label: "factory-budget", number: 12 },
        {
          kind: "guard.audit",
          label: "factory-budget",
          number: 12,
          id: "factory-budget:12:start",
        },
      ],
      budget({ refused: [] }),
    );

    expect(written).toContainEqual(
      expect.objectContaining({ kind: "guard.pass", number: 12 }),
    );
  });
});

describe("recordFactoryBudget records nothing outside audit", () => {
  it("writes nothing in enforce, where the refused tickets are dropped and not measured", async () => {
    const written = await run(
      [WRITER],
      budget({ mode: "enforce", refused: [11] }),
    );

    expect(written).toEqual([]);
  });
});

describe("recordFactoryBudgetFor records through the main checkout's ledger", () => {
  const context = {
    deps: { clock: { now: () => new Date(AT) } },
  } as unknown as CommandContext;

  it("refuses with the ledger's own error, and records nothing, when the ledger cannot be opened", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "no main checkout" });

    const recorded = recordFactoryBudgetFor(
      context,
      { mode: "audit", refused: [11] },
      READY,
    );

    await expect(recorded).rejects.toBeInstanceOf(QueueError);
    await expect(recorded).rejects.toThrow("no main checkout");
  });

  it("writes the audit records through the ledger it opened, stamped at the clock's time", async () => {
    const fake = fakeLedger([WRITER]);
    vi.mocked(openLedger).mockResolvedValue({ ledger: fake.ledger });

    await recordFactoryBudgetFor(
      context,
      { mode: "audit", refused: [11] },
      READY,
    );

    expect(fake.write.mock.calls.map((call) => call[0])).toContainEqual(
      expect.objectContaining({
        kind: "guard.audit",
        number: 11,
        occurredAt: AT,
      }),
    );
  });
});
