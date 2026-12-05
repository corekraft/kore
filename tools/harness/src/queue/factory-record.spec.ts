import { describe, expect, it, vi } from "vitest";
import type { Ledger, LedgerEvent } from "../ledger/index.js";
import { recordFactoryVerdicts } from "./factory-record.js";

const NOW = "2026-01-02T10:00:00.000Z";

const writer = (id: string): LedgerEvent =>
  ({ kind: "session.launch", role: "writer", id }) as LedgerEvent;
const audit = (ticket: number, id: string): LedgerEvent =>
  ({
    kind: "guard.audit",
    label: "factory-budget",
    number: ticket,
    id,
  }) as LedgerEvent;
const pass = (ticket: number): LedgerEvent =>
  ({
    kind: "guard.pass",
    label: "factory-budget",
    number: ticket,
  }) as LedgerEvent;

function ledgerWith(events: LedgerEvent[], rejects?: string) {
  const record = vi.fn<(event: object) => Promise<unknown>>();
  record.mockResolvedValue(
    rejects === undefined ? { ok: true } : { ok: false, message: rejects },
  );
  const ledger = {
    list: vi.fn(() => Promise.resolve({ events })),
    record,
  } as unknown as Ledger;
  return { ledger, record };
}

describe("recordFactoryVerdicts names a refusal by its ticket and its origin, not by the window", () => {
  it("appends a queue refusal under the queue id, for the ticket alone", async () => {
    const { ledger, record } = ledgerWith([writer("launch-7")]);

    await recordFactoryVerdicts(
      ledger,
      NOW,
      [{ ticket: 4, outcome: "refused" }],
      "queue",
    );

    expect(record).toHaveBeenCalledWith({
      source: "terminal",
      kind: "guard.audit",
      occurredAt: NOW,
      label: "factory-budget",
      number: 4,
      id: "factory-budget:4",
    });
  });

  it("appends a spawn refusal under the spawn id, so the window knows a spawn wrote it", async () => {
    const { ledger, record } = ledgerWith([writer("launch-7")]);

    await recordFactoryVerdicts(
      ledger,
      NOW,
      [{ ticket: 4, outcome: "refused" }],
      "spawn",
    );

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ id: "factory-budget-spawn:4" }),
    );
  });

  it("writes nothing when the newest refusal for the ticket is already in this window, from either origin", async () => {
    const { ledger, record } = ledgerWith([
      writer("launch-7"),
      audit(4, "factory-budget-spawn:4"),
    ]);

    await recordFactoryVerdicts(
      ledger,
      NOW,
      [{ ticket: 4, outcome: "refused" }],
      "queue",
    );

    expect(record).not.toHaveBeenCalled();
  });

  it("writes the refusal again in a later writer window, though an earlier window refused the ticket", async () => {
    const { ledger, record } = ledgerWith([
      audit(4, "factory-budget:4"),
      writer("launch-7"),
    ]);

    await recordFactoryVerdicts(
      ledger,
      NOW,
      [{ ticket: 4, outcome: "refused" }],
      "queue",
    );

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "guard.audit", number: 4 }),
    );
  });
});

describe("recordFactoryVerdicts writes a pass only when the newest result is not already a pass", () => {
  it("appends a guard.pass for a kept ticket with no pass yet", async () => {
    const { ledger, record } = ledgerWith([audit(4, "factory-budget:4")]);

    await recordFactoryVerdicts(
      ledger,
      NOW,
      [{ ticket: 4, outcome: "kept" }],
      "queue",
    );

    expect(record).toHaveBeenCalledWith({
      source: "terminal",
      kind: "guard.pass",
      occurredAt: NOW,
      label: "factory-budget",
      number: 4,
    });
  });

  it("writes no pass again when the newest result for the ticket is a pass", async () => {
    const { ledger, record } = ledgerWith([pass(4)]);

    await recordFactoryVerdicts(
      ledger,
      NOW,
      [{ ticket: 4, outcome: "kept" }],
      "queue",
    );

    expect(record).not.toHaveBeenCalled();
  });
});

describe("recordFactoryVerdicts writes an unreadable verdict under its own id, never a pass", () => {
  it("appends a guard.audit under the unreadable id, for the ticket", async () => {
    const { ledger, record } = ledgerWith([writer("launch-7")]);

    await recordFactoryVerdicts(
      ledger,
      NOW,
      [{ ticket: 4, outcome: "unreadable" }],
      "spawn",
    );

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "guard.audit",
        number: 4,
        id: "factory-budget-unreadable:4",
      }),
    );
  });

  it("does not stand the newest pass in for an unreadable verdict, so it is written", async () => {
    const { ledger, record } = ledgerWith([pass(4), writer("launch-7")]);

    await recordFactoryVerdicts(
      ledger,
      NOW,
      [{ ticket: 4, outcome: "unreadable" }],
      "spawn",
    );

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "guard.audit" }),
    );
  });
});

describe("recordFactoryVerdicts reports a rejected ledger event and stops", () => {
  it("returns the ledger's message and writes no later verdict", async () => {
    const { ledger, record } = ledgerWith(
      [writer("launch-7")],
      "label too long",
    );

    const rejected = await recordFactoryVerdicts(
      ledger,
      NOW,
      [
        { ticket: 4, outcome: "refused" },
        { ticket: 5, outcome: "kept" },
      ],
      "queue",
    );

    expect(rejected).toBe("label too long");
    expect(record).toHaveBeenCalledTimes(1);
  });
});

describe("recordFactoryVerdicts opens a new window only at a writer's launch", () => {
  it("writes nothing again when only a researcher's launch came after the refusal, since no writer opened a window", async () => {
    const researcher = {
      kind: "session.launch",
      role: "researcher",
      id: "launch-8",
    } as LedgerEvent;
    const { ledger, record } = ledgerWith([
      writer("launch-7"),
      audit(4, "factory-budget:4"),
      researcher,
    ]);

    await recordFactoryVerdicts(
      ledger,
      NOW,
      [{ ticket: 4, outcome: "refused" }],
      "queue",
    );

    expect(record).not.toHaveBeenCalled();
  });
});
