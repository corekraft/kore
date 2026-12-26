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
