import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { windowFigures, type WindowFigures } from "./retro-audit-window.js";

const FACTORY = "factory-budget";
const W1 = "2026-01-02T09:00:00.000Z";
const U1 = "2026-01-02T09:10:00.000Z";
const P0 = "2026-01-02T08:30:00.000Z";
const L1 = "2026-01-02T10:00:00.000Z";

const warn = (ticket: number, id: string, occurredAt: string) =>
  ({
    kind: "guard.audit",
    label: FACTORY,
    number: ticket,
    id,
    occurredAt,
  }) as LedgerEvent;
const pass = (ticket: number, occurredAt: string) =>
  ({
    kind: "guard.pass",
    label: FACTORY,
    number: ticket,
    occurredAt,
  }) as LedgerEvent;
const launch = (idea: string, occurredAt: string) =>
  ({
    kind: "session.launch",
    role: "writer",
    id: occurredAt,
    occurredAt,
    idea,
  }) as LedgerEvent;

function factoryRow(events: LedgerEvent[]): Promise<WindowFigures> {
  return windowFigures(events, 0, () => Promise.resolve(undefined)).then(
    (figures) => {
      const row = figures.find((f) => f.rule === FACTORY);
      if (row === undefined) {
        throw new Error("no factory-budget row");
      }
      return row;
    },
  );
}

describe("an unreadable factory-budget verdict is never heeded, never an override, and never a pass", () => {
  it("counts an unreadable warning unresolved, even when the next launch names a ticket that passed", async () => {
    const row = await factoryRow([
      warn(11, "factory-budget-unreadable:11:w1", U1),
      pass(12, P0),
      launch("#12", L1),
    ]);

    expect(row).toMatchObject({
      warnings: 1,
      heeded: 0,
      overridden: 0,
      unresolved: 1,
    });
  });

  it("counts a launch of the flagged ticket after an unreadable record unresolved, not overridden", async () => {
    const row = await factoryRow([
      warn(11, "factory-budget:11:w1", W1),
      warn(11, "factory-budget-unreadable:11:w1", U1),
      launch("#11", L1),
    ]);

    expect(row).toMatchObject({
      warnings: 1,
      heeded: 0,
      overridden: 0,
      unresolved: 1,
    });
  });

  it("does not let an older pass for the ticket stand in for an unreadable record", async () => {
    const row = await factoryRow([
      pass(11, P0),
      warn(11, "factory-budget-unreadable:11:w1", U1),
      launch("#11", L1),
    ]);

    expect(row).toMatchObject({
      warnings: 1,
      heeded: 0,
      overridden: 0,
      unresolved: 1,
    });
  });

  it("counts a refusal warning unresolved when the ticket's newest result before the next launch is unreadable", async () => {
    const row = await factoryRow([
      warn(11, "factory-budget:11:w1", W1),
      pass(11, P0),
      warn(11, "factory-budget-unreadable:11:w1", U1),
      launch("#11", L1),
    ]);

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });
});
