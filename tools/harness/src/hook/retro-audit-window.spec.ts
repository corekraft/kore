import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { factoryFigures } from "./retro-audit-factory.js";
import {
  windowFigures,
  type PrState,
  type ReadPr,
  type WindowFigures,
} from "./retro-audit-window.js";

vi.mock("./retro-audit-factory.js", () => ({
  factoryFigures: vi.fn(() => ({
    rule: "factory-budget",
    warnings: 0,
    heeded: 0,
    overridden: 0,
    unresolved: 0,
  })),
}));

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

describe("the upstream gate's row counts false positives and carries a sample of ten", () => {
  const UPSTREAM = "judge-upstream-gate";
  const NOW = Date.parse("2026-02-01T00:00:00.000Z");
  const noFollowUps = () => Promise.resolve([]);
  const sendBack = (pr: number, occurredAt: string) =>
    ({ kind: "send-back", number: pr, occurredAt }) as LedgerEvent;

  it("lists the upstream gate's row with a too-few sample when no would-pass warning is in the window", async () => {
    const figures = await windowFigures([], SINCE, reader({}), { now: NOW });

    expect(judgeRow(figures, UPSTREAM)).toMatchObject({
      warnings: 0,
      falsePositives: 0,
      sample: expect.stringMatching(/^too few: 0 of 10/) as unknown,
    });
  });

  it("counts a would-pass warning a false positive when a judge send-back lands within 14 days of its merge", async () => {
    const figures = await windowFigures(
      [
        judge("guard.audit", UPSTREAM, 42, "abc1234", WARN),
        sendBack(42, AFTER_MERGE),
      ],
      SINCE,
      reader({ 42: MERGED }),
      { now: NOW, readFollowUps: noFollowUps },
    );

    expect(judgeRow(figures, UPSTREAM)).toMatchObject({
      warnings: 1,
      falsePositives: 1,
    });
  });

  it("reports the sample met once ten would-pass pull requests merged clean and their 14 days closed", async () => {
    const numbers = Array.from({ length: 10 }, (_, i) => i + 1);
    const figures = await windowFigures(
      numbers.map((pr) => judge("guard.audit", UPSTREAM, pr, "abc1234", WARN)),
      SINCE,
      reader(Object.fromEntries(numbers.map((pr) => [pr, MERGED]))),
      { now: NOW, readFollowUps: noFollowUps },
    );

    expect(judgeRow(figures, UPSTREAM)).toMatchObject({
      warnings: 10,
      falsePositives: 0,
      sample: expect.stringMatching(/^sample met: 10 /) as unknown,
    });
  });
});

describe("windowFigures lists the factory-budget row last, from the factory figures", () => {
  it("hands the factory figures the same ledger events and window start, and returns their row", async () => {
    const events = [judge("guard.audit", CHARTER, 42, "abc1234", WARN)];

    const figures = await windowFigures(events, SINCE, reader({}));

    expect(factoryFigures).toHaveBeenCalledWith(events, SINCE);
    expect(figures.at(-1)).toEqual({
      rule: "factory-budget",
      warnings: 0,
      heeded: 0,
      overridden: 0,
      unresolved: 0,
    });
  });
});
