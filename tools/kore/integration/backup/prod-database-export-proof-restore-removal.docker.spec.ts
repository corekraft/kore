import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createFixture,
  destroyFixture,
  newRunDir,
  runProof,
  scriptCopy,
  type Fixture,
} from "./prod-database-export-proof-support.js";

const minute = 300_000;
const enabled = process.env["KORE_CHECK_PROD_DATABASE_EXPORT_PROOF"] === "1";

let fixture: Fixture;

test.runIf(enabled)(
  "waits until Docker no longer lists the copy after a failed restore, as after a passed one",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      FORCE_RESTORE_ERROR: "1",
      DOCKER_SLOW_REMOVE: "2",
    });

    expect(outcome.code).toBe(1);
    const calls = (await readFile(join(runDir, "docker.log"), "utf8"))
      .trim()
      .split("\n");
    const stopped = calls.findIndex((call) =>
      call.startsWith("stop kore-restore-proof-"),
    );
    expect(stopped).toBeGreaterThanOrEqual(0);
    expect(
      calls.slice(stopped + 1).some((call) => call.startsWith("ps -a")),
    ).toBe(true);
    expect(outcome.stdout).toContain("STOP: restore failed. Only the SQLSTATE");
    expect(outcome.stdout).not.toContain("STOP: the copy container");
  },
  minute,
);

test.runIf(enabled)(
  "stops with the name of the copy when Docker still lists it after a failed restore",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      FORCE_RESTORE_ERROR: "1",
      DOCKER_STUCK_COPY: "1",
    });

    expect(outcome.code).toBe(1);
    const name = (await readFile(join(runDir, "docker.log"), "utf8")).match(
      /kore-restore-proof-\d+/,
    )?.[0];
    expect(name).toBeDefined();
    expect(outcome.stdout).toContain(
      `STOP: the copy container ${name} is still present after the run. Next: remove it with docker rm -f ${name}, then run again.`,
    );
    expect(outcome.stdout).not.toContain("PASSED");
  },
  minute,
);

test.runIf(enabled)(
  "prints the restore message when a failed restore's stop fails and the copy is already gone",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      FORCE_RESTORE_ERROR: "1",
      DOCKER_COPY_DIED: "1",
    });

    expect(outcome.code).toBe(1);
    expect(outcome.stdout).toMatch(
      /STOP: restore failed\. Only the SQLSTATE and the line of the error are kept, in .*\.restore\.err\./,
    );
    expect(outcome.stdout).not.toContain("STOP: the copy container");
  },
  minute,
);

test.runIf(enabled)(
  "ends with the copy's name when a failed restore's stop fails and the copy stays",
  async () => {
    const runDir = await newRunDir(fixture);
    const copy = await scriptCopy(fixture, runDir);
    const outcome = await runProof(fixture, copy, runDir, {
      FORCE_RESTORE_ERROR: "1",
      DOCKER_FAIL_STOP: "1",
      DOCKER_STUCK_COPY: "1",
    });

    expect(outcome.code).toBe(1);
    const name = (await readFile(join(runDir, "docker.log"), "utf8")).match(
      /kore-restore-proof-\d+/,
    )?.[0];
    expect(name).toBeDefined();
    expect(outcome.stdout).toContain(
      `STOP: the copy container ${name} is still present after the run. Next: remove it with docker rm -f ${name}, then run again.`,
    );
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
