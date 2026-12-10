import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemVerdict } from "../judge/index.js";
import { Ledger } from "../ledger/index.js";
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

describe("record writes each component gate audit as a guard.audit, one per pull request and head", () => {
  const COMPONENT = {
    item: "judge-component-gate",
    file: "tools/kore/src/cluster/canary-probe.ts",
    detail:
      "would pass: canary-probe.ts is reached only through kore-canary-prober",
    fix: "the component gate is in audit mode",
  };

  it("writes a guard.audit labelled judge-component-gate for the pull request's head", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });

    await record(context(), reportOf({ audits: [COMPONENT] }));

    expect(fake.write.mock.calls.map((call) => call[0])).toContainEqual(
      expect.objectContaining({
        kind: "guard.audit",
        label: "judge-component-gate",
        id: "judge.audit:42:abc1234:judge-component-gate",
      }),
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
