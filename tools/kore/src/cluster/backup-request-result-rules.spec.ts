import { expect, test } from "vitest";
import type { BackupRequestObject } from "./backup-request.js";
import { requestLabel } from "./backup-request.js";
import { type ResultJob, verdictOf } from "./backup-request-result-rules.js";

const namespace = "auth--nonprod";
const name = "auth-backup";
const jobName = `kore-backup-daily-request-${namespace}`;
const created = "2026-12-18T10:00:00Z";
const completed = "2026-12-18T10:10:00Z";
const databases = JSON.stringify([
  { namespace, cluster: "auth-pg", postgresDatabase: "auth-db" },
]);
const request: BackupRequestObject = {
  metadata: { name, namespace, resourceVersion: "5" },
  status: { phase: "Started", jobUID: "uid-run" },
};
const now = new Date("2026-12-18T10:20:00Z");
const noRecord = async () => undefined;

function jobWith(
  status: NonNullable<ResultJob["status"]>,
  holder = name,
  args = ["kore-backup", "--databases", databases],
  uid = "uid-run",
): ResultJob {
  return {
    metadata: {
      name: jobName,
      uid,
      creationTimestamp: created,
      labels: { [requestLabel]: holder },
    },
    spec: { template: { spec: { containers: [{ args }] } } },
    status,
  };
}

const complete = {
  conditions: [{ type: "Complete", status: "True" }],
  completionTime: completed,
};

test("fails when the Job is a different run from the one the request recorded, so a replaced Job is never a success", async () => {
  const verdict = await verdictOf(
    request,
    jobWith({ ...complete }, name, undefined, "uid-replaced"),
    noRecord,
    now,
  );

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("is not the run this request recorded"),
  });
});

test("fails when the request records no uid, so no Job can be proven to be its run", async () => {
  const unrecorded: BackupRequestObject = {
    metadata: request.metadata,
    status: { phase: "Started" },
  };
  const verdict = await verdictOf(
    unrecorded,
    jobWith({ ...complete }),
    noRecord,
    now,
  );

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("is not the run this request recorded"),
  });
});

test("fails with the result unknown when the Job is missing", async () => {
  const verdict = await verdictOf(request, undefined, noRecord, now);

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("result is unknown"),
  });
});

test("fails naming the other request when the Job's request label names it", async () => {
  const verdict = await verdictOf(
    request,
    jobWith({}, "auth-old"),
    noRecord,
    now,
  );

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("auth-old"),
  });
});

test("fails with the Job's reason when the Job's Failed condition is True", async () => {
  const failed = jobWith({
    conditions: [
      { type: "Failed", status: "True", reason: "BackoffLimitExceeded" },
    ],
  });

  const verdict = await verdictOf(request, failed, noRecord, now);

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("BackoffLimitExceeded"),
  });
  expect(verdict?.message).toContain("start the request again");
});

test("succeeds when the Job completes and a freshness record newer than the Job exists", async () => {
  const freshness = async () => ({
    "auth-pg": JSON.stringify({ time: "2026-12-18T10:05:00Z" }),
  });

  const verdict = await verdictOf(request, jobWith(complete), freshness, now);

  expect(verdict).toMatchObject({ phase: "Succeeded" });
});

test("fails with no manifest exactly 1800 seconds after the Job completed, when no record exists", async () => {
  const verdict = await verdictOf(
    request,
    jobWith(complete),
    noRecord,
    new Date("2026-12-18T10:40:00Z"),
  );

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("no manifest"),
  });
  expect(verdict?.message).toContain("start the request again");
});

test("keeps waiting, with no verdict, when the freshness record is not newer than the Job", async () => {
  const older = async () => ({
    "auth-pg": JSON.stringify({ time: "2026-12-18T09:59:00Z" }),
  });
  const sameTime = async () => ({
    "auth-pg": JSON.stringify({ time: created }),
  });

  expect(
    await verdictOf(request, jobWith(complete), older, now),
  ).toBeUndefined();
  expect(
    await verdictOf(request, jobWith(complete), sameTime, now),
  ).toBeUndefined();
});

test("waits, with no verdict, while the Job is still running", async () => {
  const verdict = await verdictOf(
    request,
    jobWith({ active: 1 }),
    noRecord,
    now,
  );

  expect(verdict).toBeUndefined();
});

test("waits, with no verdict, for the record within 1800 seconds of completion", async () => {
  const verdict = await verdictOf(
    request,
    jobWith(complete),
    noRecord,
    new Date("2026-12-18T10:39:59Z"),
  );

  expect(verdict).toBeUndefined();
});

test("fails when the Job names no --databases argument", async () => {
  const noDatabases = jobWith(complete, name, ["kore-backup"]);

  const verdict = await verdictOf(request, noDatabases, noRecord, now);

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("names no --databases argument"),
  });
});

test("fails naming the namespace when the --databases argument has no entry for it", async () => {
  const otherNamespace = jobWith(complete, name, [
    "kore-backup",
    "--databases",
    JSON.stringify([{ namespace: "billing--nonprod", cluster: "billing-pg" }]),
  ]);

  const verdict = await verdictOf(request, otherNamespace, noRecord, now);

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining(`names no database for ${namespace}`),
  });
});

test("fails naming the freshness record when the record for the cluster is not JSON", async () => {
  const malformed = async () => ({ "auth-pg": "{not json" });

  const verdict = await verdictOf(request, jobWith(complete), malformed, now);

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining(
      "freshness record for auth-pg is not a JSON object",
    ),
  });
});

test("fails naming the freshness record when the record for the cluster is JSON null", async () => {
  const nullRecord = async () => ({ "auth-pg": "null" });

  const verdict = await verdictOf(request, jobWith(complete), nullRecord, now);

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining(
      "freshness record for auth-pg is not a JSON object",
    ),
  });
});

test.each(["null", "{}"])(
  "fails naming the Job when its --databases argument is the JSON value %s, not a list",
  async (value) => {
    const notAList = jobWith(complete, name, [
      "kore-backup",
      "--databases",
      value,
    ]);

    const verdict = await verdictOf(request, notAList, noRecord, now);

    expect(verdict).toMatchObject({
      phase: "Failed",
      message: expect.stringContaining(
        `the --databases argument of backup job ${jobName} is not a JSON list`,
      ),
    });
  },
);

test("fails, with the result unknown, when the completion time is not a date", async () => {
  const badTime = jobWith({
    conditions: [{ type: "Complete", status: "True" }],
    completionTime: "not-a-time",
  });

  const verdict = await verdictOf(request, badTime, noRecord, now);

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("is not a date"),
  });
  expect(verdict?.message).toContain("start the request again");
});

test("fails naming the Job when its --databases argument is not JSON", async () => {
  const malformedArgs = jobWith(complete, name, [
    "kore-backup",
    "--databases",
    "[not json",
  ]);

  const verdict = await verdictOf(request, malformedArgs, noRecord, now);

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining(
      `the --databases argument of backup job ${jobName} is not a JSON list`,
    ),
  });
});

test("fails naming the missing completion time when a complete Job has none", async () => {
  const noCompletionTime = jobWith({
    conditions: [{ type: "Complete", status: "True" }],
  });

  const verdict = await verdictOf(request, noCompletionTime, noRecord, now);

  expect(verdict).toMatchObject({
    phase: "Failed",
    message: expect.stringContaining("has no completion time"),
  });
});
