import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  copyContainers,
  createFixture,
  destroyFixture,
  docker,
  dockerLog,
  expectPrivateOutput,
  filesUnder,
  containsMarker,
  removeCopiesOf,
  type Fixture,
  newRunDir,
  resetDatabase,
  runProof,
  scriptCopy,
  startLeftover,
  undercurrent,
} from "./prod-database-export-proof-support.js";
import { SQL_ASCII_PROD_SQL } from "./prod-database-export-proof-stubs-support.js";

const minute = 300_000;
const enabled = process.env["KORE_CHECK_PROD_DATABASE_EXPORT_PROOF"] === "1";
const usage = "usage: prod-database-export-proof.sh <identity-file> check|run";

let fixture: Fixture;

test.runIf(enabled)(
  "passes when the schema, the row counts and the schema version of both databases with non-ASCII rows match",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir);

    expect(outcome.code).toBe(0);
    expect(outcome.stdout).toMatch(/PASSED \d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z/);
    expect(
      outcome.stdout.match(
        /tables 3, changed during the export 0, outside the range 0/g,
      ),
    ).toHaveLength(2);
    expect(outcome.stdout.match(/restore: passed/g)).toHaveLength(2);
    expect(outcome.stdout.match(/schema: the same/g)).toHaveLength(2);
    expect(outcome.stdout).toContain("schema version: the same (7)");
    expect(outcome.stdout).toContain("schema version: the same (26.0-change)");
    expect(outcome.stdout).not.toMatch(
      /note|schema_migrations|databasechangelog/,
    );
    expect(await copyContainers()).toBe("");

    await expectPrivateOutput(runDir);
  },
  minute,
);

test.runIf(enabled)(
  "stops with the number of different schema lines when the copy lacks an index",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      DROP_INDEX: "1",
    });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toContain("STOP: schema differs in 1 lines");
    expect(outcome.stdout).toMatch(/STOP: .+\. Next: /);
    expect(outcome.stdout).not.toContain("PASSED");
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "stops on PostgreSQL 18 when the copy database is made with no encoding",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir, (source) =>
      source.replace(
        /^  copy_exec createdb .*$/m,
        "  copy_exec createdb -h /restore -U postgres -O app app",
      ),
    );
    const outcome = await runProof(fixture, copy, runDir);

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toContain("== undercurrent-db");
    expect(outcome.stdout).toContain("STOP: schema differs in 1 lines");
    expect(outcome.stdout).toMatch(/STOP: .+\. Next: /);
    expect(outcome.stdout).not.toContain("== keycloak-db");
    expect(outcome.stdout).not.toContain("PASSED");
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "stops before the export when the prod database is not UTF8",
  async () => {
    await docker(
      ["exec", "-i", undercurrent, "psql", "-q", "-v", "ON_ERROR_STOP=1"],
      SQL_ASCII_PROD_SQL,
    );
    try {
      const runDir = await newRunDir(fixture);
      const copy = await scriptCopy(fixture, runDir);
      const outcome = await runProof(fixture, copy, runDir);

      expect(outcome.code).toBe(1);
      expect(outcome.stdout).toMatch(
        /STOP: the encoding of the prod database is not UTF8\. Next: /,
      );
      expect(existsSync(join(runDir, ".kore", "exports"))).toBe(false);
      expect(await copyContainers()).toBe("");
    } finally {
      await resetDatabase(undercurrent);
    }
  },
  minute,
);

test.runIf(enabled)(
  "prints the usage line and exits 2 when the arguments are missing or the mode is not check or run, and names an unreadable identity",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const missing = await runProof(fixture, copy, runDir, {}, []);
    const badMode = await runProof(fixture, copy, runDir, {}, [
      fixture.identity,
      "nope",
    ]);

    expect(missing.code).toBe(2);
    expect(missing.stderr).toContain(usage);
    expect(badMode.code).toBe(2);
    expect(badMode.stderr).toContain(usage);
    const unreadable = await runProof(fixture, copy, runDir, {}, [
      join(runDir, "no-such-identity.txt"),
      "check",
    ]);
    expect(unreadable.code).toBe(1);
    expect(unreadable.stdout).toMatch(
      /STOP: the identity file cannot be read\. Next: /,
    );
  },
  minute,
);

test.runIf(enabled)(
  "keeps no row data of a failed restore, only the SQLSTATE and the line",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      FORCE_RESTORE_ERROR: "1",
    });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(/STOP: restore failed\..* Next: /);
    expect(await containsMarker(runDir, outcome)).toBe(false);
    const kept = (await filesUnder(join(runDir, ".kore"))).find((file) =>
      file.endsWith("uc-18.restore.err"),
    );
    if (kept === undefined) {
      throw new Error("the failed restore kept no uc-18.restore.err file");
    }
    expect(await readFile(kept, "utf8")).toMatch(/psql:.*: ERROR: +22P02/);
    expect(statSync(kept).mode & 0o777).toBe(0o600);
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "keeps no error text of a failed export and prints none",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      FORCE_EXPORT_ERROR: "1",
    });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: export of namespace .* failed with exit status \d+\. .* Next: /,
    );
    expect(await containsMarker(runDir, outcome)).toBe(false);
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "names the copy container for its run and starts it with no log driver",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    await runProof(fixture, copy, runDir);

    const runs = (await dockerLog(runDir))
      .split("\n")
      .filter((line) => line.startsWith("run "));
    expect(runs).toHaveLength(2);
    for (const line of runs) {
      expect(line).toContain("--log-driver none");
    }
    const names = new Set(runs.map((line) => line.match(/--name (\S+)/)?.[1]));
    expect([...names]).toEqual([
      expect.stringMatching(/^kore-restore-proof-\d+$/),
    ]);
  },
  minute,
);

test.runIf(enabled)(
  "warns about another left copy and leaves it running",
  async () => {
    const name = "kore-restore-proof-1";
    await startLeftover(fixture, name);
    try {
      const runDir = await newRunDir(fixture);
      const copy = await scriptCopy(fixture, runDir);
      const outcome = await runProof(fixture, copy, runDir);

      expect(outcome.code).toBe(0);
      expect(outcome.stdout).toContain(
        `WARNING: another copy is still present: ${name}.`,
      );
      expect(await copyContainers()).toContain(name);
    } finally {
      await docker(["rm", "-f", name]).catch(() => "");
    }
  },
  minute,
);

test.runIf(enabled)(
  "stops with a named cause when a copy row count is outside the range",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      FORCE_EXTRA_ROW: "1",
    });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: a row count is outside the range .*\. Next: /,
    );
    expect(outcome.stdout).not.toContain("PASSED");
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "stops with a next step when docker ps or an image pull fails, and never prints PASSED",
  async () => {
    for (const failing of [
      { DOCKER_FAIL_PS: "1" },
      { DOCKER_FAIL_PULL: "1" },
    ]) {
      const runDir = await newRunDir(fixture);
      const copy = await scriptCopy(fixture, runDir);
      const outcome = await runProof(fixture, copy, runDir, failing);

      expect(outcome.code).toBe(1);
      expect(outcome.stdout).toMatch(
        /STOP: (docker ps failed|the pinned image .* cannot be pulled)\. Next: /,
      );
      expect(outcome.stdout).not.toContain("check passed");
      expect(outcome.stdout).not.toContain("PASSED");
    }
  },
  minute,
);

test.runIf(enabled)(
  "refuses to pass while its own copy container is still running",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      DOCKER_KEEP_COPY: "1",
    });
    await removeCopiesOf(runDir);

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: the copy container kore-restore-proof-\d+ is still present after the run\. Next: /,
    );
    expect(outcome.stdout).not.toContain("PASSED");
  },
  minute,
);

beforeAll(async () => {
  if (enabled) {
    fixture = await createFixture();
  }
}, minute);

afterAll(async () => {
  if (enabled) {
    await destroyFixture(fixture);
  }
});
