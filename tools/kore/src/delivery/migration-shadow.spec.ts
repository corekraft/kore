import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";
import {
  realMigrationRuns,
  shadowMigration,
  shadowMigrationFlag,
  type BackupVerdict,
  type ShadowCloneSource,
  type ShadowMigrationInputs,
} from "./migration-shadow.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));

const liveDatabase = "app_orders";
const cloneUrl = "postgres://shadow-clone-placeholder/app_orders";
const dir = "/work/orders";
const baseEnv = { PATH: "/usr/bin" };
const environment = { features: { "shadow-migration": true } };
const schemaMigration = {
  path: "migrations/0007_add_index.sql",
  kind: "schema" as const,
};
const dataMigration = {
  path: "migrations/0008_backfill_totals.sql",
  kind: "data" as const,
};

const restorable: BackupVerdict = { restorable: true, database: liveDatabase };
const notRestorable: BackupVerdict = {
  restorable: false,
  database: liveDatabase,
  reason: "no passing restore drill of any database",
};

function source(
  overrides: Partial<{ sizeBytes: number; ok: boolean }> = {},
): ShadowCloneSource & {
  sizeOf: ReturnType<typeof vi.fn>;
  clone: ReturnType<typeof vi.fn>;
  discard: ReturnType<typeof vi.fn>;
} {
  return {
    sizeOf: vi.fn().mockResolvedValue(overrides.sizeBytes ?? 1024),
    clone: vi
      .fn()
      .mockResolvedValue(
        overrides.ok === false
          ? { ok: false, reason: "the live primary refused the copy" }
          : { ok: true, clone: { database: liveDatabase, url: cloneUrl } },
      ),
    discard: vi.fn().mockResolvedValue(undefined),
  };
}

function scripted(...outcomes: ("ok" | Error)[]) {
  const run = vi.fn<Runner["run"]>();
  for (const outcome of outcomes) {
    if (outcome === "ok") {
      run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    } else {
      run.mockRejectedValueOnce(outcome);
    }
  }
  return { run } satisfies Runner & { run: ReturnType<typeof vi.fn> };
}

const failed = (command: string, stderr: string, code = 1): CommandError =>
  new CommandError(command, [], { stdout: "", stderr, code });

function inputs(
  overrides: Partial<ShadowMigrationInputs> = {},
): ShadowMigrationInputs {
  return {
    environment,
    database: liveDatabase,
    migrations: [schemaMigration],
    ceilingBytes: 10 * 1024,
    restorable: vi.fn().mockResolvedValue(restorable),
    source: source(),
    runner: scripted("ok", "ok", "ok"),
    dir,
    baseEnv,
    steps: {
      apply: "/eval/apply-migrations",
      previousSuite: "/eval/previous-suite",
      newSuite: "/eval/new-suite",
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("the shadow migration is read from the shadow-migration flag, off unless it is on", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  await shadowMigration(inputs());
  expect(shadowMigrationFlag).toBe("shadow-migration");
  expect(featureEnabled).toHaveBeenCalledWith(environment, "shadow-migration");
});

test("with the flag off nothing is cloned, checked or run, and the real migration runs as before", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const run = scripted();
  const clones = source();
  const restorableCheck = vi.fn();
  const outcome = await shadowMigration(
    inputs({ runner: run, source: clones, restorable: restorableCheck }),
  );
  expect(outcome).toEqual({ outcome: "not-gated" });
  expect(realMigrationRuns(outcome)).toBe(true);
  expect(restorableCheck).not.toHaveBeenCalled();
  expect(clones.clone).not.toHaveBeenCalled();
  expect(run.run).not.toHaveBeenCalled();
});

test("without a restorable backup there is no shadow run, the output says so, and the real migration still runs", async () => {
  const clones = source();
  const run = scripted();
  const outcome = await shadowMigration(
    inputs({
      restorable: vi.fn().mockResolvedValue(notRestorable),
      source: clones,
      runner: run,
    }),
  );
  expect(outcome.outcome).toBe("skipped");
  expect(outcome).toEqual({
    outcome: "skipped",
    message: `the shadow run of ${liveDatabase} is skipped: no restorable backup of it exists (no passing restore drill of any database), so no shadow run happens and the real migration runs as it would without one`,
  });
  expect(realMigrationRuns(outcome)).toBe(true);
  expect(clones.clone).not.toHaveBeenCalled();
  expect(run.run).not.toHaveBeenCalled();
});

test("a database over the size ceiling is refused before any copy is made, the ceiling is named, and the real migration is stopped", async () => {
  const clones = source({ sizeBytes: 10 * 1024 + 1 });
  const run = scripted();
  const outcome = await shadowMigration(
    inputs({ ceilingBytes: 10 * 1024, source: clones, runner: run }),
  );
  expect(outcome).toEqual({
    outcome: "refused",
    message: `the shadow run of ${liveDatabase} is refused before any copy is made: the database is 10241 bytes, over the shadow size ceiling of 10240 bytes that this app sets, so the real migration is stopped. Raise this app's shadow size ceiling or reduce the database, then sync again`,
  });
  expect(realMigrationRuns(outcome)).toBe(false);
  expect(clones.clone).not.toHaveBeenCalled();
  expect(run.run).not.toHaveBeenCalled();
  expect(clones.discard).not.toHaveBeenCalled();
});

test("a database exactly at the size ceiling is not refused", async () => {
  const outcome = await shadowMigration(
    inputs({
      ceilingBytes: 10 * 1024,
      source: source({ sizeBytes: 10 * 1024 }),
    }),
  );
  expect(outcome.outcome).toBe("passed");
});

test("a clone that cannot be made fails the shadow run and stops the real migration", async () => {
  const run = scripted();
  const outcome = await shadowMigration(
    inputs({ source: source({ ok: false }), runner: run }),
  );
  expect(outcome).toEqual({
    outcome: "failed",
    message: `the shadow run of ${liveDatabase} failed: the clone could not be made (the live primary refused the copy), so the real migration is stopped. Fix the copy of the database, then sync again`,
  });
  expect(realMigrationRuns(outcome)).toBe(false);
  expect(run.run).not.toHaveBeenCalled();
});

test("passing steps run in order on the clone, the real migration runs, and the clone is discarded", async () => {
  const run = scripted("ok", "ok", "ok");
  const clones = source();
  const outcome = await shadowMigration(
    inputs({ runner: run, source: clones }),
  );
  expect(outcome.outcome).toBe("passed");
  expect(realMigrationRuns(outcome)).toBe(true);
  expect(run.run).toHaveBeenNthCalledWith(
    1,
    "/eval/apply-migrations",
    [schemaMigration.path],
    { cwd: dir, env: { PATH: "/usr/bin", DATABASE_URL: cloneUrl } },
  );
  expect(run.run).toHaveBeenNthCalledWith(2, "/eval/previous-suite", [], {
    cwd: dir,
    env: { PATH: "/usr/bin", DATABASE_URL: cloneUrl },
  });
  expect(run.run).toHaveBeenNthCalledWith(3, "/eval/new-suite", [], {
    cwd: dir,
    env: { PATH: "/usr/bin", DATABASE_URL: cloneUrl },
  });
  expect(clones.discard).toHaveBeenCalledTimes(1);
});

test("a failing migration step stops the real migration and skips both suites", async () => {
  const run = scripted(
    failed("/eval/apply-migrations", "relation orders does not exist"),
  );
  const clones = source();
  const outcome = await shadowMigration(
    inputs({ runner: run, source: clones }),
  );
  expect(outcome.outcome).toBe("failed");
  expect(realMigrationRuns(outcome)).toBe(false);
  expect(outcome).toEqual({
    outcome: "failed",
    message: `the shadow run of ${liveDatabase} failed at applying the release's migrations (exit 1): relation orders does not exist; the real migration is stopped. Fix the failing step against a copy of the database, then sync again`,
  });
  expect(run.run).toHaveBeenCalledTimes(1);
  expect(clones.discard).toHaveBeenCalledTimes(1);
});

test("a step that times out is reported as a timeout with its duration, and stops the real migration", async () => {
  const timedOut = new CommandTimeoutError(
    "/eval/new-suite",
    [],
    { stdout: "", stderr: "still waiting on a lock", code: 137 },
    600000,
    true,
  );
  const run = scripted("ok", "ok", timedOut);
  const outcome = await shadowMigration(inputs({ runner: run }));
  expect(outcome).toEqual({
    outcome: "failed",
    message: `the shadow run of ${liveDatabase} failed at the new release's suite (timed out after 600000 ms, escalated to a kill): still waiting on a lock; the real migration is stopped. Fix the failing step against a copy of the database, then sync again`,
  });
});

test("a failing previous suite stops the real migration before the new suite runs", async () => {
  const run = scripted(
    "ok",
    failed("/eval/previous-suite", "expected 3 rows, found 2"),
  );
  const outcome = await shadowMigration(inputs({ runner: run }));
  expect(outcome.outcome).toBe("failed");
  expect(realMigrationRuns(outcome)).toBe(false);
  expect(run.run).toHaveBeenCalledTimes(2);
});

test("a failing new suite stops the real migration", async () => {
  const run = scripted(
    "ok",
    "ok",
    failed("/eval/new-suite", "assertion failed"),
  );
  const outcome = await shadowMigration(inputs({ runner: run }));
  expect(outcome.outcome).toBe("failed");
  expect(realMigrationRuns(outcome)).toBe(false);
  expect(run.run).toHaveBeenCalledTimes(3);
});

test("a shadow run that fails redacts the clone's connection URL from its output", async () => {
  const run = scripted(
    failed("/eval/apply-migrations", `could not connect to ${cloneUrl}`),
  );
  const outcome = await shadowMigration(inputs({ runner: run }));
  expect(outcome.outcome).toBe("failed");
  expect(JSON.stringify(outcome)).not.toContain(cloneUrl);
  expect(JSON.stringify(outcome)).toContain("<redacted>");
});

test("a data migration is shadow-run like a schema migration, and a failing one stops the real migration", async () => {
  const run = scripted("ok", "ok", "ok");
  const passing = await shadowMigration(
    inputs({ migrations: [dataMigration], runner: run }),
  );
  expect(passing.outcome).toBe("passed");
  expect(run.run).toHaveBeenNthCalledWith(
    1,
    "/eval/apply-migrations",
    [dataMigration.path],
    expect.anything(),
  );

  const failing = scripted(
    failed("/eval/apply-migrations", "update touched 0 rows"),
  );
  const stopped = await shadowMigration(
    inputs({ migrations: [dataMigration], runner: failing }),
  );
  expect(stopped.outcome).toBe("failed");
  expect(realMigrationRuns(stopped)).toBe(false);
});

test("a release with schema and data migrations applies both on the clone in one step", async () => {
  const run = scripted("ok", "ok", "ok");
  await shadowMigration(
    inputs({ migrations: [schemaMigration, dataMigration], runner: run }),
  );
  expect(run.run).toHaveBeenNthCalledWith(
    1,
    "/eval/apply-migrations",
    [schemaMigration.path, dataMigration.path],
    expect.anything(),
  );
});

test("an error that is not a command failure is rethrown, and the clone is still discarded", async () => {
  const run = scripted(new Error("the runner broke"));
  const clones = source();
  await expect(
    shadowMigration(inputs({ runner: run, source: clones })),
  ).rejects.toThrow("the runner broke");
  expect(clones.discard).toHaveBeenCalledTimes(1);
});
