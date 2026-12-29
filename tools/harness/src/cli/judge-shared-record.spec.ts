import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemVerdict } from "../judge/index.js";
import { windowFigures } from "../hook/index.js";
import { Ledger, type LedgerEvent } from "../ledger/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { CLOCK, reportOf } from "./judge-command-support.js";
import { recordEvidence } from "./judge-evidence.js";
import { record } from "./judge-shared.js";

vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  Ledger: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("./judge-evidence.js");

const CHARTER: ItemVerdict = {
  item: "charter-review",
  rule: "judge-charter-review",
  mode: "audit",
  result: "fail",
  detail: "docs/charter.md changed",
};

const context = () => contextWith({ clock: CLOCK }, {}, false);

beforeEach(() => {
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(recordEvidence).mockResolvedValue();
});

const UPSTREAM = {
  item: "judge-upstream-gate",
  file: "tools/kore/src/cli/commands-backup-data.ts",
  detail: "would pass: dataBackupCommand refuses on database-backups",
  fix: "the loop moves the rule to enforce",
};

describe("record writes each upstream gate audit as a guard.audit, one per pull request and head", () => {
  it("writes a guard.audit labelled judge-upstream-gate for the pull request's head", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ audits: [UPSTREAM] }));

    expect(fake.write.mock.calls.map((call) => call[0])).toContainEqual(
      expect.objectContaining({
        kind: "guard.audit",
        label: "judge-upstream-gate",
        id: "judge.audit:42:abc1234:judge-upstream-gate",
      }),
    );
  });

  it("names the gate and its flags on the upstream guard.audit", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });
    const gate =
      "dataBackupCommand in tools/kore/src/cli/commands-backup-data.ts";

    await record(
      context(),
      reportOf({
        audits: [{ ...UPSTREAM, gate, flags: "database-backups" }],
      }),
    );

    expect(fake.write.mock.calls.map((call) => call[0])).toContainEqual(
      expect.objectContaining({
        label: "judge-upstream-gate",
        gate,
        flags: "database-backups",
      }),
    );
  });

  it("writes nothing for the upstream gate when its audit is already logged for this head", async () => {
    const fake = fakeLedger([
      {
        kind: "guard.audit",
        id: "judge.audit:42:abc1234:judge-upstream-gate",
        label: "judge-upstream-gate",
      },
    ]);
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ audits: [UPSTREAM] }));

    expect(fake.write.mock.calls.map((call) => call[0].label)).not.toContain(
      "judge-upstream-gate",
    );
  });
});

describe("record writes each enforced upstream pass as a guard.pass, one per pull request and head", () => {
  const ENFORCED = {
    file: "tools/kore/src/cli/commands-backup-data.ts",
    rule: "judge-upstream-gate",
  };

  it("writes a guard.pass labelled judge-upstream-gate for the pull request's head", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ idea: "3954", upstreamPass: ENFORCED }));

    expect(fake.write.mock.calls.map((call) => call[0])).toContainEqual(
      expect.objectContaining({
        kind: "guard.pass",
        label: "judge-upstream-gate",
        id: "judge.pass:42:abc1234:judge-upstream-gate",
        number: 42,
        idea: "3954",
      }),
    );
  });

  it("writes nothing for the enforced pass when it is already logged for this head", async () => {
    const fake = fakeLedger([
      {
        kind: "guard.pass",
        id: "judge.pass:42:abc1234:judge-upstream-gate",
        label: "judge-upstream-gate",
        number: 42,
      },
    ]);
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ upstreamPass: ENFORCED }));

    expect(fake.write.mock.calls.map((call) => call[0])).not.toContainEqual(
      expect.objectContaining({ kind: "guard.pass" }),
    );
  });

  it("writes no upstream guard.audit for an enforced pass", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ upstreamPass: ENFORCED }));

    expect(fake.write.mock.calls.map((call) => call[0])).not.toContainEqual(
      expect.objectContaining({ kind: "guard.audit" }),
    );
  });
});

const APP_FLAG = "judge-app-flag-refusals";
const APP_FLAG_AUDITS = [
  {
    item: `${APP_FLAG}/prod-on`,
    file: "infra/environments/nonprod/flags/undercurrent.json",
    detail: "undercurrent.cockpit-product-card in prod is refused: prodOn",
    fix: "the refusal is in audit mode",
  },
  {
    item: `${APP_FLAG}/undeclared`,
    file: "infra/environments/nonprod/flags/undercurrent.json",
    detail: "undercurrent.cockpit-ledger is refused: undeclared",
    fix: "the refusal is in audit mode",
  },
];

function writtenWith(
  write: { mock: { calls: unknown[][] } },
  label: string,
): unknown[] {
  return write.mock.calls
    .map(([input]) => input as { label?: string })
    .filter((input) => input.label === label);
}

describe("record writes the app flag refusals as one guard.audit labelled judge-app-flag-refusals, one per pull request and head", () => {
  it("writes one guard.audit for the pull request's head, however many forms refuse", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ audits: APP_FLAG_AUDITS }));

    expect(writtenWith(fake.write, APP_FLAG)).toEqual([
      expect.objectContaining({
        kind: "guard.audit",
        label: APP_FLAG,
        id: "judge.audit:42:abc1234:judge-app-flag-refusals",
      }),
    ]);
  });

  it("writes nothing for the app flag refusals when their audit is already logged for this head", async () => {
    const fake = fakeLedger([
      {
        kind: "guard.audit",
        id: "judge.audit:42:abc1234:judge-app-flag-refusals",
        label: APP_FLAG,
      },
    ]);
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ audits: APP_FLAG_AUDITS }));

    expect(writtenWith(fake.write, APP_FLAG)).toEqual([]);
  });

  it("writes no app flag guard.audit when the report has no app flag refusal", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({}));

    expect(writtenWith(fake.write, APP_FLAG)).toEqual([]);
  });

  it("writes no guard.pass for the app flag refusals, since the audit only observes them", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ audits: APP_FLAG_AUDITS }));

    expect(writtenWith(fake.write, APP_FLAG)).not.toContainEqual(
      expect.objectContaining({ kind: "guard.pass" }),
    );
  });
});

describe("the app flag guard.audit that record writes counts in the audit window", () => {
  it("counts the guard.audit that one run of record writes as one warning in the audit window", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ audits: APP_FLAG_AUDITS }));
    const written = fake.write.mock.calls.map(
      ([input]) => input as LedgerEvent,
    );
    const figures = await windowFigures(written, 0, () =>
      Promise.resolve({ state: "OPEN" }),
    );

    expect(figures.find((row) => row.rule === APP_FLAG)).toEqual({
      rule: APP_FLAG,
      warnings: 1,
      heeded: 0,
      overridden: 0,
      unresolved: 1,
    });
  });
});

describe("record writes a tracked rule's result beside the verdict", () => {
  it("writes the guard.audit for a tracked rule that failed in audit, with the verdict's other records", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(
      context(),
      reportOf({ checklist: [CHARTER], audited: [CHARTER] }),
    );

    expect(fake.write.mock.calls.map((call) => call[0])).toContainEqual(
      expect.objectContaining({
        kind: "guard.audit",
        label: "judge-charter-review",
        id: "judge.audit:42:abc1234:judge-charter-review",
        number: 42,
      }),
    );
  });
});
