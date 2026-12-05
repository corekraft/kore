import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import {
  windowFigures,
  type PrState,
  type ReadPr,
  type WindowFigures,
} from "./retro-audit-window.js";
import { scan } from "./retro-scan.js";

const SINCE = 0;
const MERGED: PrState = {
  state: "MERGED",
  mergedAt: "2026-01-03T00:00:00.000Z",
  headRefOid: "abc1234",
};

const judge = (
  kind: "guard.audit" | "guard.pass",
  rule: string,
  pr: number,
  head: string,
  occurredAt: string,
): LedgerEvent =>
  ({
    kind,
    label: rule,
    id: `judge.${kind === "guard.audit" ? "audit" : "pass"}:${pr}:${head}:${rule}`,
    occurredAt,
  }) as LedgerEvent;

const MERGED_LATE: PrState = {
  ...MERGED,
  mergedAt: "2026-01-10T00:00:00.000Z",
};

const CHARTER = "judge-charter-review";
const WARN = "2026-01-02T10:00:00.000Z";
const PASS = "2026-01-02T11:00:00.000Z";
const FAIL = "2026-01-02T11:30:00.000Z";
const AFTER_MERGE = "2026-01-03T01:00:00.000Z";

const reader =
  (states: Record<number, PrState | undefined>): ReadPr =>
  (pr) =>
    Promise.resolve(states[pr]);

function judgeRow(figures: WindowFigures[], rule = CHARTER): WindowFigures {
  const row = figures.find((f) => f.rule === rule);
  if (row === undefined) {
    throw new Error(`no row for ${rule}`);
  }
  return row;
}

describe("a judge warning is heeded only when the PR merged at a head that passed before the merge", () => {
  it("counts a warning heeded when the newest result before the merge is a pass at the merged head", async () => {
    const figures = await windowFigures(
      [
        judge("guard.audit", CHARTER, 42, "abc1234", WARN),
        judge("guard.pass", CHARTER, 42, "abc1234", PASS),
      ],
      SINCE,
      reader({ 42: MERGED }),
    );

    expect(judgeRow(figures)).toMatchObject({
      warnings: 1,
      heeded: 1,
      overridden: 0,
      unresolved: 0,
    });
  });

  it("counts a merge over a fail as overridden", async () => {
    const figures = await windowFigures(
      [
        judge("guard.audit", CHARTER, 42, "abc1234", WARN),
        judge("guard.audit", CHARTER, 42, "abc1234", FAIL),
      ],
      SINCE,
      reader({ 42: MERGED }),
    );

    expect(judgeRow(figures)).toMatchObject({ heeded: 0, overridden: 1 });
  });

  it("counts a pass recorded only after the merge as overridden, not heeded", async () => {
    const figures = await windowFigures(
      [
        judge("guard.audit", CHARTER, 42, "abc1234", WARN),
        judge("guard.pass", CHARTER, 42, "abc1234", AFTER_MERGE),
      ],
      SINCE,
      reader({ 42: MERGED }),
    );

    expect(judgeRow(figures)).toMatchObject({ heeded: 0, overridden: 1 });
  });

  it("counts a pass at an earlier head as no pass for the merged head, so overridden", async () => {
    const figures = await windowFigures(
      [
        judge("guard.audit", CHARTER, 42, "old0000", WARN),
        judge("guard.pass", CHARTER, 42, "old0000", PASS),
      ],
      SINCE,
      reader({ 42: MERGED }),
    );

    expect(judgeRow(figures)).toMatchObject({ heeded: 0, overridden: 1 });
  });

  it("leaves a warning on a PR still open unresolved, never heeded", async () => {
    const figures = await windowFigures(
      [
        judge("guard.audit", CHARTER, 42, "abc1234", WARN),
        judge("guard.pass", CHARTER, 42, "abc1234", PASS),
      ],
      SINCE,
      reader({ 42: { state: "OPEN" } }),
    );

    expect(judgeRow(figures)).toMatchObject({ heeded: 0, unresolved: 1 });
  });

  it("leaves a warning on a PR closed unmerged unresolved", async () => {
    const figures = await windowFigures(
      [judge("guard.audit", CHARTER, 42, "abc1234", WARN)],
      SINCE,
      reader({ 42: { state: "CLOSED" } }),
    );

    expect(judgeRow(figures)).toMatchObject({ unresolved: 1, overridden: 0 });
  });
});

describe("a judge warning that cannot be read is never heeded, and counts once", () => {
  it("never counts a warning heeded when GitHub could not be read", async () => {
    const figures = await windowFigures(
      [
        judge("guard.audit", CHARTER, 42, "abc1234", WARN),
        judge("guard.pass", CHARTER, 42, "abc1234", PASS),
      ],
      SINCE,
      reader({ 42: undefined }),
    );

    expect(judgeRow(figures)).toMatchObject({
      warnings: 1,
      heeded: 0,
      unresolved: 1,
    });
  });

  it("counts one warning per rule and PR, however many heads and reruns wrote one", async () => {
    const figures = await windowFigures(
      [
        judge("guard.audit", CHARTER, 42, "old0000", WARN),
        judge("guard.audit", CHARTER, 42, "old0000", WARN),
        judge(
          "guard.audit",
          CHARTER,
          42,
          "abc1234",
          "2026-01-02T10:30:00.000Z",
        ),
        judge("guard.pass", CHARTER, 42, "abc1234", PASS),
      ],
      SINCE,
      reader({ 42: MERGED }),
    );

    expect(judgeRow(figures)).toMatchObject({ warnings: 1, heeded: 1 });
  });

  it("leaves out a warning written before --since", async () => {
    const figures = await windowFigures(
      [judge("guard.audit", CHARTER, 42, "abc1234", WARN)],
      Date.parse("2026-01-02T12:00:00.000Z"),
      reader({ 42: MERGED }),
    );

    expect(judgeRow(figures)).toMatchObject({ warnings: 0 });
  });
});

const FACTORY = "factory-budget";

const factoryWarn = (ticket: number, id: string, occurredAt: string) =>
  ({
    kind: "guard.audit",
    label: FACTORY,
    number: ticket,
    id,
    occurredAt,
  }) as LedgerEvent;
const factoryPass = (ticket: number, occurredAt: string) =>
  ({
    kind: "guard.pass",
    label: FACTORY,
    number: ticket,
    occurredAt,
  }) as LedgerEvent;
const launch = (
  idea: string | undefined,
  occurredAt: string,
  id = occurredAt,
) =>
  ({
    kind: "session.launch",
    role: "writer",
    id,
    occurredAt,
    ...(idea === undefined ? {} : { idea }),
  }) as LedgerEvent;

const W1 = "2026-01-02T09:00:00.000Z";
const P0 = "2026-01-02T09:30:00.000Z";
const L1 = "2026-01-02T10:00:00.000Z";
const L2 = "2026-01-02T11:00:00.000Z";

function factoryRow(
  events: LedgerEvent[],
  since = SINCE,
): Promise<WindowFigures> {
  return windowFigures(events, since, reader({})).then((figures) => {
    const row = figures.find((f) => f.rule === FACTORY);
    if (row === undefined) {
      throw new Error("no factory-budget row");
    }
    return row;
  });
}

describe("a factory-budget warning is heeded only by a next writer launch on a ticket that passed", () => {
  it("counts it heeded when the next writer launch names a ticket whose newest result is a pass", async () => {
    const row = await factoryRow([
      factoryWarn(11, "factory-budget:11:w1", W1),
      factoryPass(12, P0),
      launch("#12", L1),
    ]);

    expect(row).toMatchObject({ warnings: 1, heeded: 1, overridden: 0 });
  });

  it("counts it overridden when the next writer launch is for the flagged ticket still refused", async () => {
    const row = await factoryRow([
      factoryWarn(11, "factory-budget:11:w1", W1),
      launch("#11", L1),
    ]);

    expect(row).toMatchObject({ heeded: 0, overridden: 1 });
  });

  it("leaves it unresolved when no writer launches after the warning", async () => {
    const row = await factoryRow([factoryWarn(11, "factory-budget:11:w1", W1)]);

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("leaves it unresolved when the next writer launch names no idea", async () => {
    const row = await factoryRow([
      factoryWarn(11, "factory-budget:11:w1", W1),
      factoryPass(12, P0),
      launch(undefined, L1),
    ]);

    expect(row).toMatchObject({ heeded: 0, unresolved: 1 });
  });

  it("leaves it unresolved when the launch names a parent number with no factory-budget result", async () => {
    const row = await factoryRow([
      factoryWarn(11, "factory-budget:11:w1", W1),
      launch("#3268", L1),
    ]);

    expect(row).toMatchObject({ heeded: 0, overridden: 0, unresolved: 1 });
  });

  it("never skips an unresolved launch to a later one that would be heeded", async () => {
    const row = await factoryRow([
      factoryWarn(11, "factory-budget:11:w1", W1),
      factoryPass(12, P0),
      launch("#3268", L1),
      launch("#12", L2),
    ]);

    expect(row).toMatchObject({ heeded: 0, unresolved: 1 });
  });

  it("leaves a warning unresolved when the next launch is for a ticket another warning refused", async () => {
    const row = await factoryRow([
      factoryWarn(11, "factory-budget:11:w1", W1),
      factoryWarn(13, "factory-budget:13:w1b", P0),
      launch("#13", L1),
    ]);

    expect(row).toMatchObject({
      warnings: 2,
      heeded: 0,
      overridden: 1,
      unresolved: 1,
    });
  });

  it("counts one warning per ticket and window, however many runs listed it", async () => {
    const row = await factoryRow([
      factoryWarn(11, "factory-budget:11:w1", W1),
      factoryWarn(11, "factory-budget:11:w1", "2026-01-02T09:30:00.000Z"),
      factoryPass(12, P0),
      launch("#12", L1),
    ]);

    expect(row).toMatchObject({ warnings: 1, heeded: 1 });
  });
});

describe("the scan lists a judge rule as promotable only after five warnings, all heeded", () => {
  const heededWindow = (count: number): LedgerEvent[] =>
    Array.from({ length: count }, (_, i) => {
      const at = `2026-01-0${i + 1}T09:00:00.000Z`;
      return [
        judge("guard.audit", CHARTER, 100 + i, "abc1234", at),
        judge("guard.pass", CHARTER, 100 + i, "abc1234", at),
      ];
    }).flat();

  const promotableAfter = async (count: number): Promise<string[]> => {
    const merged = Object.fromEntries(
      Array.from({ length: count }, (_, i) => [100 + i, MERGED_LATE]),
    );
    const figures = await windowFigures(
      heededWindow(count),
      SINCE,
      reader(merged),
    );
    return (await scan([], { ledgerAudits: figures })).rules.promotable;
  };

  it("lists the rule as promotable with five warnings, every one heeded", async () => {
    expect(await promotableAfter(5)).toContain(CHARTER);
  });

  it("does not list the rule with four warnings, however many were heeded", async () => {
    expect(await promotableAfter(4)).not.toContain(CHARTER);
  });
});
