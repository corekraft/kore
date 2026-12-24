import { execFile } from "node:child_process";
import { watch } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  containsMarker,
  copyContainers,
  createFixture,
  destroyFixture,
  docker,
  filesUnder,
  type Fixture,
  marker,
  newRunDir,
  removeCopiesOf,
  resetDatabase,
  runProof,
  scriptCopy,
  scriptPath,
  undercurrent,
  waitForDatabase,
} from "./prod-database-export-proof-support.js";

const minute = 300_000;
const enabled = process.env["KORE_CHECK_PROD_DATABASE_EXPORT_PROOF"] === "1";
const execFileAsync = promisify(execFile);

let fixture: Fixture;

test.runIf(enabled)(
  "stops when a table with a space in its name has no rows in the copy",
  async () => {
    await docker(
      [
        "exec",
        "-i",
        undercurrent,
        "psql",
        "-q",
        "-d",
        "app",
        "-v",
        "ON_ERROR_STOP=1",
      ],
      'CREATE TABLE "My Table" (id int);\nINSERT INTO "My Table" SELECT generate_series(1, 5);\n',
    );
    try {
      const runDir = await newRunDir(fixture);
      const copy = await scriptCopy(fixture, runDir);
      const outcome = await runProof(fixture, copy, runDir, {
        DELETE_IN_COPY: 'public."My Table"',
      });

      expect(outcome.code).toBe(1);
      expect(outcome.stdout).toMatch(
        /STOP: a row count is outside the range .*\. Next: /,
      );
      expect(outcome.stdout).toMatch(
        /tables \d+, changed during the export \d+, outside the range 1\n/,
      );
      expect(outcome.stdout).not.toContain("PASSED");
      expect(await copyContainers()).toBe("");
    } finally {
      await resetDatabase(undercurrent);
    }
  },
  minute,
);

test.runIf(enabled)(
  "restores the export this run made, not a newer file from another export",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, { DECOY_NEWER: "1" });

    expect(outcome.code).toBe(0);
    expect(outcome.stdout).toMatch(/PASSED \d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z/);
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "stops when the export file does not match the sha256 and size in its manifest",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      FORCE_MANIFEST_MISMATCH: "1",
    });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: the export file undercurrent-db-\S+\.sql\.age does not match its manifest \S+\.manifest\.json\. Next: /,
    );
    expect(outcome.stdout).not.toContain("restore: passed");
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "says the restore failed before any SQL error when the copy cannot be reached",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      DOCKER_FAIL_RESTORE_CONN: "1",
    });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: restore failed before psql read any SQL error, so the decryption or the connection to the copy failed\. Next: /,
    );
    expect(outcome.stdout).not.toContain("Only the SQLSTATE");
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "stops with the cluster named when it has no primary",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, { NO_PRIMARY: "1" });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: the cluster undercurrent-db in namespace undercurrent--prod has no primary\. Next: /,
    );
    expect(outcome.stdout).not.toContain("PASSED");
  },
  minute,
);

test.runIf(enabled)(
  "warns when the copy container cannot be stopped and names the command that removes it",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      DOCKER_FAIL_STOP: "1",
    });
    await removeCopiesOf(runDir);

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /WARNING: the copy container kore-restore-proof-\d+ could not be stopped, and it may still hold restored prod data\. Next: run docker rm -f kore-restore-proof-\d+, then run again\./,
    );
    expect(outcome.stdout).not.toContain("PASSED");
  },
  minute,
);

test.runIf(enabled)(
  "names the last database error and the next step when a fake database does not start",
  async () => {
    const name = "kore-proof-startup-check";
    await docker(["rm", "-f", name]).catch(() => "");
    await docker([
      "run",
      "-d",
      "--name",
      name,
      fixture.image18,
      "sleep",
      "120",
    ]);
    try {
      await expect(waitForDatabase(name, fixture.image18, 2)).rejects.toThrow(
        /the fake database kore-proof-startup-check did not start: docker exec exited \d+: .*psql.*\. Next: check that Docker can start the pinned image, then run the spec again\./,
      );
    } finally {
      await docker(["rm", "-f", name]).catch(() => "");
    }
  },
  minute,
);

test.runIf(enabled)(
  "names the retention label when the export lists no file for a cluster",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      NO_EXPORT_LIST: "1",
    });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: the export lists 0 files for undercurrent-db, so the cluster lacks the label platform\.kore\.dev\/retention=Retain\. Next: check the retention column of the cluster list printed at the start; have the owner of the cluster set platform\.kore\.dev\/retention=Retain on it, then run this proof again\./,
    );
    expect(outcome.stdout).not.toContain("restore: passed");
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "stops at the check when the identity opens no prod recipient",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const other = join(runDir, "other-identity.txt");
    await execFileAsync("age-keygen", ["-o", other]);
    const outcome = await runProof(fixture, copy, runDir, {}, [other, "check"]);

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: the identity opens no prod recipient\. Next: /,
    );
    expect(outcome.stdout).not.toContain("check passed");
  },
  minute,
);

test.runIf(enabled)(
  "stops when the copy's newest schema version differs from prod",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      FORCE_VERSION_DIFF: "1",
    });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(/STOP: schema version differs\. Next: /);
    expect(outcome.stdout).not.toContain("PASSED");
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test.runIf(enabled)(
  "keeps a restore error of more than 64 KiB, with row data, off the temporary directory",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const scratch = join(runDir, "scratch");
    await mkdir(scratch);
    const created: string[] = [];
    const watcher = watch(scratch, (_event, name) => {
      if (name) {
        created.push(name);
      }
    });
    const outcome = await runProof(fixture, copy, runDir, {
      DOCKER_RESTORE_STDERR: `${marker} ${"x".repeat(70_000)}`,
      TMPDIR: scratch,
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    watcher.close();

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(/STOP: restore failed\. Only the SQLSTATE/);
    expect(created.filter((name) => name.startsWith("sh-thd"))).toEqual([]);
    expect(await containsMarker(runDir, outcome)).toBe(false);
    for (const file of await filesUnder(scratch)) {
      expect(await readFile(file, "utf8")).not.toContain(marker);
    }
    expect(await copyContainers()).toBe("");
  },
  minute,
);

test("keeps the recipients of the script equal to the prod recipients in .sops.yaml", async () => {
  const sops = await readFile(
    join(dirname(scriptPath), "../../../../.sops.yaml"),
    "utf8",
  );
  const prodRule =
    sops
      .split("  - path_regex")
      .find((rule) => rule.includes("infra/environments/prod/secrets/")) ?? "";
  const sopsRecipients =
    prodRule
      .match(/age: (.+)/)?.[1]
      ?.split(",")
      .map((key) => key.trim()) ?? [];
  const script = await readFile(scriptPath, "utf8");
  const scriptRecipients =
    script.match(/^RECIPIENTS="([^"]*)"$/m)?.[1]?.split(" ") ?? [];

  expect(sopsRecipients).toHaveLength(2);
  expect(scriptRecipients).toEqual(sopsRecipients);
});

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
