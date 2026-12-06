import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import {
  factoryEventKindOf,
  factoryWindowsOf,
  type FactoryEventKind,
} from "../queue/index.js";
import { factoryFigures } from "./retro-audit-factory.js";

vi.mock("../queue/index.js", () => ({
  factoryEventKindOf: vi.fn(),
  factoryWindowsOf: vi.fn(),
}));

const FACTORY = "factory-budget";
const SINCE = 0;

const kinds = new Map<LedgerEvent, FactoryEventKind>();
const windows = new Map<LedgerEvent, number>();

beforeEach(() => {
  kinds.clear();
  windows.clear();
  vi.mocked(factoryEventKindOf).mockImplementation((e) => kinds.get(e));
  vi.mocked(factoryWindowsOf).mockImplementation((events) =>
    events.map((e) => windows.get(e) ?? 0),
  );
});

const audit = (
  kind: FactoryEventKind,
  ticket: number,
  occurredAt: string,
  window: number,
): LedgerEvent => {
  const event = {
    kind: "guard.audit",
    label: FACTORY,
    number: ticket,
    occurredAt,
  } as LedgerEvent;
  kinds.set(event, kind);
  windows.set(event, window);
  return event;
};

const refusal = (ticket: number, occurredAt: string, window: number) =>
  audit("queue-refusal", ticket, occurredAt, window);
const spawnRefusal = (ticket: number, occurredAt: string, window: number) =>
  audit("spawn-refusal", ticket, occurredAt, window);
const unreadable = (ticket: number, occurredAt: string, window: number) =>
  audit("unreadable", ticket, occurredAt, window);

const pass = (
  ticket: number,
  occurredAt: string,
  window: number,
): LedgerEvent => {
  const event = {
    kind: "guard.pass",
    label: FACTORY,
    number: ticket,
    occurredAt,
  } as LedgerEvent;
  kinds.set(event, "pass");
  windows.set(event, window);
  return event;
};

const launch = (idea: string | undefined, occurredAt: string): LedgerEvent =>
  ({
    kind: "session.launch",
    role: "writer",
    id: occurredAt,
    occurredAt,
    ...(idea === undefined ? {} : { idea }),
  }) as LedgerEvent;

const W1 = "2026-01-02T09:00:00.000Z";
const U1 = "2026-01-02T09:10:00.000Z";
const P0 = "2026-01-02T09:30:00.000Z";
const W1B = "2026-01-02T10:30:00.000Z";
const P1 = "2026-01-02T10:45:00.000Z";
const L1 = "2026-01-02T10:00:00.000Z";
const L2 = "2026-01-02T11:00:00.000Z";

describe("factoryFigures reports no factory-budget warning when the ledger holds none", () => {
  it("returns a factory-budget row with every count at zero", () => {
    expect(factoryFigures([], SINCE)).toEqual({
      rule: FACTORY,
      warnings: 0,
      heeded: 0,
      overridden: 0,
      unresolved: 0,
    });
  });

  it("leaves out a warning written before since", () => {
    const row = factoryFigures(
      [refusal(11, W1, 0), launch("#11", L1)],
      Date.parse(L1),
    );

    expect(row).toMatchObject({ warnings: 0, overridden: 0 });
  });
});

describe("a factory-budget warning is one per writer window, however many tickets it refused", () => {
  it("counts five refusals in one window as one warning, heeded by one unrelated passing launch", () => {
    const row = factoryFigures(
      [
        refusal(11, W1, 0),
        refusal(12, W1, 0),
        refusal(13, W1, 0),
        refusal(14, W1, 0),
        refusal(15, W1, 0),
        pass(16, P0, 0),
        launch("#16", L1),
      ],
      SINCE,
    );

    expect(row).toMatchObject({
      warnings: 1,
      heeded: 1,
      overridden: 0,
      unresolved: 0,
    });
  });

  it("counts one warning for each writer window that refused a ticket", () => {
    const row = factoryFigures(
      [
        refusal(11, W1, 0),
        pass(12, P0, 0),
        launch("#12", L1),
        refusal(13, W1B, 1),
        pass(14, P1, 1),
        launch("#14", L2),
      ],
      SINCE,
    );

    expect(row).toMatchObject({ warnings: 2, heeded: 2 });
  });
});

describe("a factory-budget warning is heeded only by the first later writer launch, on a ticket that passed", () => {
  it("counts it heeded when the next writer launch names a ticket whose newest result is a pass", () => {
    const row = factoryFigures(
      [refusal(11, W1, 0), pass(12, P0, 0), launch("#12", L1)],
      SINCE,
    );

    expect(row).toMatchObject({ warnings: 1, heeded: 1, overridden: 0 });
  });

  it("counts it overridden when the next writer launch is for the flagged ticket still refused", () => {
    const row = factoryFigures([refusal(11, W1, 0), launch("#11", L1)], SINCE);

    expect(row).toMatchObject({ heeded: 0, overridden: 1 });
  });

  it("leaves it unresolved when no writer launches after the warning", () => {
    const row = factoryFigures([refusal(11, W1, 0)], SINCE);

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("leaves it unresolved when the next writer launch names no idea", () => {
    const row = factoryFigures(
      [refusal(11, W1, 0), pass(12, P0, 0), launch(undefined, L1)],
      SINCE,
    );

    expect(row).toMatchObject({ heeded: 0, unresolved: 1 });
  });

  it("leaves it unresolved when the launch names a parent number with no factory-budget result", () => {
    const row = factoryFigures(
      [refusal(11, W1, 0), launch("#3268", L1)],
      SINCE,
    );

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("leaves it unresolved when the launch is for a flagged ticket whose newest result is a pass", () => {
    const row = factoryFigures(
      [refusal(11, W1, 0), pass(11, P0, 0), launch("#11", L1)],
      SINCE,
    );

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("never skips an unresolved launch to a later one that would be heeded", () => {
    const row = factoryFigures(
      [
        refusal(11, W1, 0),
        pass(12, P0, 0),
        launch("#3268", L1),
        launch("#12", L2),
      ],
      SINCE,
    );

    expect(row).toMatchObject({ heeded: 0, unresolved: 1 });
  });
});

describe("a later writer launch of a flagged ticket still refused overrides the warning", () => {
  it("counts a heeded first launch overridden when a later launch is for a flagged ticket still refused", () => {
    const row = factoryFigures(
      [
        refusal(11, W1, 0),
        pass(12, P0, 0),
        launch("#12", L1),
        launch("#11", L2),
      ],
      SINCE,
    );

    expect(row).toMatchObject({ warnings: 1, heeded: 0, overridden: 1 });
  });

  it("counts a spawn refusal overridden when an interleaved launch comes before its own launch", () => {
    const row = factoryFigures(
      [
        spawnRefusal(11, W1, 0),
        pass(12, P0, 0),
        launch("#12", L1),
        launch("#11", L2),
      ],
      SINCE,
    );

    expect(row).toMatchObject({ heeded: 0, overridden: 1 });
  });
});

describe("a refusal first written by spawn is never heeded", () => {
  it("leaves it unresolved when its ticket never launched, even though the next launch passed", () => {
    const row = factoryFigures(
      [spawnRefusal(11, W1, 0), pass(12, P0, 0), launch("#12", L1)],
      SINCE,
    );

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("counts it overridden by its own launch of the refused ticket", () => {
    const row = factoryFigures(
      [spawnRefusal(11, W1, 0), launch("#11", L1)],
      SINCE,
    );

    expect(row).toMatchObject({ heeded: 0, overridden: 1 });
  });

  it("leaves it unresolved when no launch follows it", () => {
    const row = factoryFigures([spawnRefusal(11, W1, 0)], SINCE);

    expect(row).toMatchObject({ heeded: 0, unresolved: 1 });
  });
});

describe("an unreadable factory-budget verdict is never heeded, never an override, and never a pass", () => {
  it("counts an unreadable warning unresolved, even when the next launch names a ticket that passed", () => {
    const row = factoryFigures(
      [unreadable(11, U1, 0), pass(12, P0, 0), launch("#12", L1)],
      SINCE,
    );

    expect(row).toMatchObject({
      warnings: 1,
      heeded: 0,
      overridden: 0,
      unresolved: 1,
    });
  });

  it("counts a launch of the flagged ticket after an unreadable record unresolved, not overridden", () => {
    const row = factoryFigures(
      [refusal(11, W1, 0), unreadable(11, U1, 0), launch("#11", L1)],
      SINCE,
    );

    expect(row).toMatchObject({
      warnings: 1,
      heeded: 0,
      overridden: 0,
      unresolved: 1,
    });
  });

  it("does not let an older pass for the ticket stand in for an unreadable record", () => {
    const row = factoryFigures(
      [pass(11, P0, 0), unreadable(11, U1, 0), launch("#11", L1)],
      SINCE,
    );

    expect(row).toMatchObject({
      warnings: 1,
      heeded: 0,
      overridden: 0,
      unresolved: 1,
    });
  });

  it("counts a refusal warning unresolved when the ticket's newest result before the next launch is unreadable", () => {
    const row = factoryFigures(
      [
        refusal(11, W1, 0),
        pass(11, P0, 0),
        unreadable(11, U1, 0),
        launch("#11", L1),
      ],
      SINCE,
    );

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });
});
