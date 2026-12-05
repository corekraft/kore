import { describe, expect, it } from "vitest";
import type { ItemVerdict } from "../judge/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { CLOCK, reportOf } from "./judge-command-support.js";
import { recordTracked } from "./judge-shared.js";

const CHARTER: ItemVerdict = {
  item: "charter-review",
  rule: "judge-charter-review",
  mode: "audit",
  result: "fail",
  detail: "docs/charter.md changed",
};
const CHARTER_PASS: ItemVerdict = {
  ...CHARTER,
  result: "pass",
};
const SCAN: ItemVerdict = {
  item: "scan",
  rule: "judge-scan",
  mode: "audit",
  result: "fail",
};

const context = () => contextWith({ clock: CLOCK }, {}, false);

function run(
  events: Partial<LedgerEvent>[],
  report: ReturnType<typeof reportOf>,
) {
  const fake = fakeLedger(events);
  return recordTracked(context(), fake.ledger, report).then(() =>
    fake.write.mock.calls.map((call) => call[0]),
  );
}

describe("recordTracked writes the warning for a tracked rule that failed in audit", () => {
  it("writes one guard.audit labelled with the rule, naming the PR, at its head", async () => {
    const written = await run(
      [],
      reportOf({ checklist: [CHARTER], audited: [CHARTER] }),
    );

    expect(written).toEqual([
      {
        source: "github",
        kind: "guard.audit",
        occurredAt: "2026-01-02T03:04:05.000Z",
        label: "judge-charter-review",
        id: "judge.audit:42:abc1234:judge-charter-review",
        number: 42,
      },
    ]);
  });

  it("writes nothing for an untracked rule, which the judge's own record covers", async () => {
    const written = await run(
      [],
      reportOf({ checklist: [SCAN], audited: [SCAN] }),
    );

    expect(written).toEqual([]);
  });
});

describe("recordTracked writes the pass for a tracked rule that was evaluated and passed", () => {
  it("writes a guard.pass labelled with the rule, naming the PR and head in its id", async () => {
    const written = await run([], reportOf({ checklist: [CHARTER_PASS] }));

    expect(written).toEqual([
      {
        source: "github",
        kind: "guard.pass",
        occurredAt: "2026-01-02T03:04:05.000Z",
        label: "judge-charter-review",
        id: "judge.pass:42:abc1234:judge-charter-review",
        number: 42,
      },
    ]);
  });

  it("writes nothing when the rule is not in the checklist, as when its flag is off", async () => {
    const written = await run([], reportOf({ checklist: [] }));

    expect(written).toEqual([]);
  });

  it("writes no pass for a rule that could not be read, which is a warning in audit", async () => {
    const unread: ItemVerdict = {
      ...CHARTER,
      result: "unverified",
      detail: "the owner could not be read",
    };
    const written = await run(
      [],
      reportOf({ checklist: [unread], audited: [unread] }),
    );

    expect(written.map((e) => (e as { kind: string }).kind)).toEqual([
      "guard.audit",
    ]);
  });
});

describe("recordTracked writes every evaluation, so a flip stays in order", () => {
  it("writes nothing on a rerun at the same head when the newest result is that same pass", async () => {
    const written = await run(
      [
        {
          kind: "guard.pass",
          id: "judge.pass:42:abc1234:judge-charter-review",
          label: "judge-charter-review",
          number: 42,
        },
      ],
      reportOf({ checklist: [CHARTER_PASS] }),
    );

    expect(written).toEqual([]);
  });

  it("writes a pass again when the newest result for the rule is a fail at the same head", async () => {
    const written = await run(
      [
        {
          kind: "guard.audit",
          id: "judge.audit:42:abc1234:judge-charter-review",
          label: "judge-charter-review",
          number: 42,
        },
      ],
      reportOf({ checklist: [CHARTER_PASS] }),
    );

    expect(written).toHaveLength(1);
  });

  it("writes nothing on a rerun when the newest result is the same fail at the same head", async () => {
    const written = await run(
      [
        {
          kind: "guard.audit",
          id: "judge.audit:42:abc1234:judge-charter-review",
          label: "judge-charter-review",
          number: 42,
        },
      ],
      reportOf({ checklist: [CHARTER], audited: [CHARTER] }),
    );

    expect(written).toEqual([]);
  });

  it("writes a fail after a pass at the same head, in the order the runs happened", async () => {
    const fake = fakeLedger();
    await recordTracked(
      context(),
      fake.ledger,
      reportOf({ checklist: [CHARTER_PASS] }),
    );
    await recordTracked(
      context(),
      fake.ledger,
      reportOf({ checklist: [CHARTER], audited: [CHARTER] }),
    );

    expect(
      fake.write.mock.calls.map((call) => (call[0] as { kind: string }).kind),
    ).toEqual(["guard.pass", "guard.audit"]);
  });
});

describe("recordTracked writes nothing without a head", () => {
  it("skips a report whose head is unknown", async () => {
    const { head: _head, ...withoutHead } = reportOf({
      checklist: [CHARTER],
      audited: [CHARTER],
    });
    const written = await run([], withoutHead);

    expect(written).toEqual([]);
  });
});
