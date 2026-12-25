import { inspect } from "node:util";
import { expect, test } from "vitest";
import { run, tag } from "./agent-substrate-golden-job-support.js";

test("records the store into the ConfigMap with the settings of the Job", async () => {
  const { outcome, written } = await run("record");
  expect(outcome.passed).toBe(true);
  const record = JSON.parse(written[0]!.data["digests.json"]!);
  expect(record.snapshots[0].snapshotUri).toBe(
    `s3://ate-golden/atespaces/agent-runtime/tags/${tag}`,
  );
  expect(record.snapshots[0].recordedAt).toBe("2026-12-30T10:00:00.000Z");
});

test("says that the address of the Kubernetes API can have changed, and prints no address", async () => {
  const failure = await run("record", (url) => url.host === "10.43.0.1").catch(
    (error: unknown) => inspect(error),
  );
  expect(failure).toContain(
    "Cannot reach the Kubernetes API (ETIMEDOUT). The address of the API server can have changed since the install. Run `kore platform up --environment <environment>` again, then run the Job again.",
  );
  expect(failure).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
});

test("gives back an error of the Kubernetes API that has no code, with its message and cause", async () => {
  const broken = new TypeError("made-up failure", {
    cause: new Error("made-up cause"),
  });
  await expect(
    run("record", (url) => {
      if (url.host === "10.43.0.1") {
        throw broken;
      }
      return false;
    }),
  ).rejects.toBe(broken);
});
