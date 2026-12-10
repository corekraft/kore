import { describe, expect, it } from "vitest";
import { parseEvent } from "./schema.js";

const audit = {
  source: "github",
  kind: "guard.audit",
  occurredAt: "2026-01-02T03:04:05.000Z",
  label: "judge-upstream-gate",
  id: "judge.audit:42:abc1234:judge-upstream-gate",
  number: 42,
  gate: "dataBackupCommand in tools/kore/src/cli/commands-backup-data.ts",
  flags: "database-backups",
};

describe("the gate and its flags on a guard.audit", () => {
  it("accepts the gate and its flags on a guard.audit", () => {
    expect(parseEvent(audit, "input").ok).toBe(true);
  });

  it("refuses the gate on a guard.pass, which names no gate", () => {
    expect(parseEvent({ ...audit, kind: "guard.pass" }, "input")).toMatchObject(
      { ok: false, field: "gate" },
    );
  });

  it("refuses a flags value with a control character in it", () => {
    expect(
      parseEvent({ ...audit, flags: "database\nbackups" }, "input"),
    ).toMatchObject({ ok: false, field: "flags" });
  });
});
