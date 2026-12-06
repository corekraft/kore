import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import type {
  DrillEvidence,
  DrillEvidenceRecord,
  DrillResult,
  DrillSource,
} from "./backup-evidence.js";
import { recordRestoreDrill } from "./backup-drill-record.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

const NOW = new Date("2026-12-06T12:00:00.000Z");

const ENVIRONMENT = { name: "vps", features: {} };

function drillStore() {
  const append = vi.fn<(record: DrillEvidenceRecord) => Promise<void>>(
    async () => undefined,
  );
  const read = vi.fn<() => Promise<readonly DrillEvidenceRecord[]>>(
    async () => [],
  );
  const evidence: DrillEvidence = { append, read };
  return { evidence, append, read };
}

function inputs(evidence: DrillEvidence) {
  return { environment: ENVIRONMENT, now: NOW, evidence };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("a passing controller drill is appended once, stamped with the clock, and reported as recorded", async () => {
  const { evidence, append } = drillStore();
  const outcome = await recordRestoreDrill(
    { database: "app", source: "controller", result: "passed" },
    inputs(evidence),
  );
  expect(outcome).toEqual({
    recorded: true,
    record: {
      source: "controller",
      time: "2026-12-06T12:00:00.000Z",
      database: "app",
      result: "passed",
    },
  });
  expect(append.mock.calls).toEqual([
    [
      {
        source: "controller",
        time: "2026-12-06T12:00:00.000Z",
        database: "app",
        result: "passed",
      },
    ],
  ]);
});

test("a weekly-canary drill is appended under the canary's own database, so its source is kept", async () => {
  const { evidence, append } = drillStore();
  const outcome = await recordRestoreDrill(
    { database: "canary", source: "weekly-canary", result: "passed" },
    inputs(evidence),
  );
  expect(outcome).toEqual({
    recorded: true,
    record: {
      source: "weekly-canary",
      time: "2026-12-06T12:00:00.000Z",
      database: "canary",
      result: "passed",
    },
  });
  expect(append).toHaveBeenCalledTimes(1);
});

test("a failed drill is appended too, so the evidence keeps the failure", async () => {
  const { evidence, append } = drillStore();
  const outcome = await recordRestoreDrill(
    { database: "app", source: "controller", result: "failed" },
    inputs(evidence),
  );
  expect(outcome).toEqual({
    recorded: true,
    record: {
      source: "controller",
      time: "2026-12-06T12:00:00.000Z",
      database: "app",
      result: "failed",
    },
  });
  expect(append).toHaveBeenCalledTimes(1);
});

test("a source other than controller or weekly-canary is refused and nothing is appended", async () => {
  for (const source of ["manual", "Controller", ""]) {
    const { evidence, append } = drillStore();
    const outcome = await recordRestoreDrill(
      { database: "app", source: source as DrillSource, result: "passed" },
      inputs(evidence),
    );
    expect(outcome).toEqual({
      recorded: false,
      reason: `the drill source "${source}" is not a drill source: a restore drill records as controller or weekly-canary, so name one of those`,
    });
    expect(append).not.toHaveBeenCalled();
  }
});

test("a result other than passed or failed is refused and nothing is appended", async () => {
  const { evidence, append } = drillStore();
  const outcome = await recordRestoreDrill(
    { database: "app", source: "controller", result: "pending" as DrillResult },
    inputs(evidence),
  );
  expect(outcome).toEqual({
    recorded: false,
    reason: `the drill result "pending" is not a result: a restore drill records as passed or failed`,
  });
  expect(append).not.toHaveBeenCalled();
});

test("with database-backups off, a drill is refused and nothing is appended, even a passing controller drill", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { evidence, append } = drillStore();
  const outcome = await recordRestoreDrill(
    { database: "app", source: "controller", result: "passed" },
    inputs(evidence),
  );
  expect(featureEnabled).toHaveBeenCalledWith(ENVIRONMENT, "database-backups");
  expect(outcome).toEqual({
    recorded: false,
    reason: `database-backups is off in vps, so no drill of app is recorded there; the flag turns on only through harness flag activate, after its live-run outcome is recorded (ADR 0155)`,
  });
  expect(append).not.toHaveBeenCalled();
});

test("the writer only appends to the drill store and never reads it back", async () => {
  const { evidence, read } = drillStore();
  await recordRestoreDrill(
    { database: "app", source: "controller", result: "passed" },
    inputs(evidence),
  );
  expect(read).not.toHaveBeenCalled();
});
