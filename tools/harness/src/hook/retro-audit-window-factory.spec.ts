import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { windowFigures, type WindowFigures } from "./retro-audit-window.js";

const FACTORY = "factory-budget";
const SINCE = 0;

const refusal = (ticket: number, occurredAt: string): LedgerEvent =>
  ({
    kind: "guard.audit",
    label: FACTORY,
    number: ticket,
    id: `factory-budget:${ticket}`,
    occurredAt,
  }) as LedgerEvent;
const spawnRefusal = (ticket: number, occurredAt: string): LedgerEvent =>
  ({
    kind: "guard.audit",
    label: FACTORY,
    number: ticket,
    id: `factory-budget-spawn:${ticket}`,
    occurredAt,
  }) as LedgerEvent;
const pass = (ticket: number, occurredAt: string): LedgerEvent =>
  ({
    kind: "guard.pass",
    label: FACTORY,
    number: ticket,
    occurredAt,
  }) as LedgerEvent;
const launch = (idea: string | undefined, occurredAt: string): LedgerEvent =>
  ({
    kind: "session.launch",
    role: "writer",
    id: occurredAt,
    occurredAt,
    ...(idea === undefined ? {} : { idea }),
  }) as LedgerEvent;

const W1 = "2026-01-02T09:00:00.000Z";
const P0 = "2026-01-02T09:30:00.000Z";
const L1 = "2026-01-02T10:00:00.000Z";
const W1B = "2026-01-02T10:30:00.000Z";
const P1 = "2026-01-02T10:45:00.000Z";
const L2 = "2026-01-02T11:00:00.000Z";

function factoryRow(events: LedgerEvent[]): Promise<WindowFigures> {
  return windowFigures(events, SINCE, () => Promise.resolve(undefined)).then(
    (figures) => {
      const row = figures.find((f) => f.rule === FACTORY);
      if (row === undefined) {
        throw new Error("no factory-budget row");
      }
      return row;
    },
  );
}

describe("a factory-budget warning is one per writer window, however many tickets it refused", () => {
  it("counts five refusals in one window as one warning, heeded by one unrelated passing launch", async () => {
    const row = await factoryRow([
      refusal(11, W1),
      refusal(12, W1),
      refusal(13, W1),
      refusal(14, W1),
      refusal(15, W1),
      pass(16, P0),
      launch("#16", L1),
    ]);

    expect(row).toMatchObject({
      warnings: 1,
      heeded: 1,
      overridden: 0,
      unresolved: 0,
    });
  });

  it("counts one warning for each writer window that refused a ticket", async () => {
    const row = await factoryRow([
      refusal(11, W1),
      pass(12, P0),
      launch("#12", L1),
      refusal(13, W1B),
      pass(14, P1),
      launch("#14", L2),
    ]);

    expect(row).toMatchObject({ warnings: 2, heeded: 2 });
  });
});

describe("a factory-budget warning is heeded only by the first later writer launch, on a ticket that passed", () => {
  it("counts it heeded when the next writer launch names a ticket whose newest result is a pass", async () => {
    const row = await factoryRow([
      refusal(11, W1),
      pass(12, P0),
      launch("#12", L1),
    ]);

    expect(row).toMatchObject({ warnings: 1, heeded: 1, overridden: 0 });
  });

  it("counts it overridden when the next writer launch is for the flagged ticket still refused", async () => {
    const row = await factoryRow([refusal(11, W1), launch("#11", L1)]);

    expect(row).toMatchObject({ heeded: 0, overridden: 1 });
  });

  it("leaves it unresolved when no writer launches after the warning", async () => {
    const row = await factoryRow([refusal(11, W1)]);

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("leaves it unresolved when the next writer launch names no idea", async () => {
    const row = await factoryRow([
      refusal(11, W1),
      pass(12, P0),
      launch(undefined, L1),
    ]);

    expect(row).toMatchObject({ heeded: 0, unresolved: 1 });
  });

  it("leaves it unresolved when the launch names a parent number with no factory-budget result", async () => {
    const row = await factoryRow([refusal(11, W1), launch("#3268", L1)]);

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("leaves it unresolved when the launch is for a flagged ticket whose newest result is a pass", async () => {
    const row = await factoryRow([
      refusal(11, W1),
      pass(11, P0),
      launch("#11", L1),
    ]);

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("never skips an unresolved launch to a later one that would be heeded", async () => {
    const row = await factoryRow([
      refusal(11, W1),
      pass(12, P0),
      launch("#3268", L1),
      launch("#12", L2),
    ]);

    expect(row).toMatchObject({ heeded: 0, unresolved: 1 });
  });
});

describe("a later writer launch of a flagged ticket still refused overrides the warning", () => {
  it("counts a heeded first launch overridden when a later launch is for a flagged ticket still refused", async () => {
    const row = await factoryRow([
      refusal(11, W1),
      pass(12, P0),
      launch("#12", L1),
      launch("#11", L2),
    ]);

    expect(row).toMatchObject({ warnings: 1, heeded: 0, overridden: 1 });
  });

  it("counts a spawn refusal overridden when an interleaved launch comes before its own launch", async () => {
    const row = await factoryRow([
      spawnRefusal(11, W1),
      pass(12, P0),
      launch("#12", L1),
      launch("#11", L2),
    ]);

    expect(row).toMatchObject({ heeded: 0, overridden: 1 });
  });
});

describe("a refusal first written by spawn is never heeded", () => {
  it("leaves it unresolved when its ticket never launched, even though the next launch passed", async () => {
    const row = await factoryRow([
      spawnRefusal(11, W1),
      pass(12, P0),
      launch("#12", L1),
    ]);

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("counts it overridden by its own launch of the refused ticket", async () => {
    const row = await factoryRow([spawnRefusal(11, W1), launch("#11", L1)]);

    expect(row).toMatchObject({ heeded: 0, overridden: 1 });
  });

  it("leaves it unresolved when no launch follows it", async () => {
    const row = await factoryRow([spawnRefusal(11, W1)]);

    expect(row).toMatchObject({ heeded: 0, unresolved: 1 });
  });
});
