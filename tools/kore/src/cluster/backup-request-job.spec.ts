import { expect, test, vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { Refusal, runLabel } from "./backup-request.js";
import { startBackupRun } from "./backup-request-job.js";

const cronJobPath =
  "/apis/batch/v1/namespaces/kore-backup/cronjobs/kore-backup-daily";
const jobsPath = "/apis/batch/v1/namespaces/kore-backup/jobs";
const jobName = "kore-backup-daily-request-auth--nonprod";
const requestName = "auth-backup";
const namespace = "auth--nonprod";
const requestLabel = "kore.dev/backup-request";

const databases = JSON.stringify([
  { namespace: "auth--nonprod", database: "auth-db" },
  { namespace: "billing--nonprod", database: "billing-db" },
]);

function template(): Record<string, unknown> {
  return {
    backoffLimit: 0,
    activeDeadlineSeconds: 3600,
    template: {
      spec: {
        restartPolicy: "Never",
        serviceAccountName: "kore-backup",
        securityContext: { runAsNonRoot: true },
        containers: [
          {
            name: "backup",
            image: "ghcr.io/corekraft/kore-backup@sha256:1",
            args: [
              "kore-backup",
              "--databases",
              databases,
              "--password-dir",
              "/secrets/passwords",
            ],
            volumeMounts: [{ name: "passwords", mountPath: "/secrets" }],
          },
        ],
        volumes: [{ name: "passwords", secret: { secretName: "backup-pw" } }],
      },
    },
  };
}

function json(status: number, body: unknown): ApiResponse {
  return { status, body: JSON.stringify(body) };
}

function fakeApi(responses: Record<string, ApiResponse>) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const request = vi.fn<ApiRequest>(async (method, path, body) => {
    calls.push({ method, path, body });
    const key = `${method} ${path}`;
    return responses[key] ?? json(404, { message: "not found" });
  });
  return { request, calls };
}

function requestObject() {
  return {
    metadata: { name: requestName, namespace, resourceVersion: "7" },
  };
}

function cronJob(): ApiResponse {
  return json(200, { spec: { jobTemplate: { spec: template() } } });
}

function jobFor(
  holder: string,
  status: Record<string, unknown>,
  labels: Record<string, string> = {
    [runLabel]: namespace,
    [requestLabel]: holder,
  },
): ApiResponse {
  return json(200, {
    metadata: { name: jobName, uid: "uid-current", labels },
    status,
  });
}

const finished = { conditions: [{ type: "Complete", status: "True" }] };

function claimedJob(calls: { method: string; path: string; body?: unknown }[]) {
  const post = calls.find((call) => call.method === "POST");
  return post?.body as { metadata: unknown; spec: Record<string, unknown> };
}

test("creates the Job from the daily CronJob template, with only the --databases value cut to the claimed entry", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });

  await startBackupRun(api, requestObject());

  const expected = template();
  const args = (
    expected.template as { spec: { containers: { args: string[] }[] } }
  ).spec.containers[0]!.args;
  args[2] = JSON.stringify([
    { namespace: "auth--nonprod", database: "auth-db" },
  ]);
  expect(claimedJob(calls).spec).toEqual(expected);
});

test("names the Job once per namespace and labels it with the request, so a second request collides", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });

  await startBackupRun(api, requestObject());

  expect(claimedJob(calls).metadata).toEqual({
    name: jobName,
    namespace: "kore-backup",
    labels: { [runLabel]: namespace, [requestLabel]: requestName },
  });
});

test("refuses a request whose namespace claims no database in the CronJob, and names the fix", async () => {
  const claimless = template();
  (
    claimless.template as { spec: { containers: { args: string[] }[] } }
  ).spec.containers[0]!.args[2] = JSON.stringify([
    { namespace: "billing--nonprod", database: "billing-db" },
  ]);
  const { request: api } = fakeApi({
    [`GET ${cronJobPath}`]: json(200, {
      spec: { jobTemplate: { spec: claimless } },
    }),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
  });

  const outcome = startBackupRun(api, requestObject());

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow(
    `the namespace ${namespace} claims no database`,
  );
  await expect(outcome).rejects.toThrow(
    "add its database to the platform config",
  );
});

test("fails with the platform config named when the CronJob is missing", async () => {
  const { request: api } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    "apply the platform config that ships it",
  );
});

test("names the call and the fix when the CronJob body is not JSON", async () => {
  const { request: api } = fakeApi({
    [`GET ${cronJobPath}`]: { status: 200, body: "<html>proxy</html>" },
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    "reading the CronJob kore-backup-daily did not return JSON",
  );
});

test("names the fix when the --databases argument is not JSON", async () => {
  const broken = template();
  (
    broken.template as { spec: { containers: { args: string[] }[] } }
  ).spec.containers[0]!.args[2] = "not-json";
  const { request: api } = fakeApi({
    [`GET ${cronJobPath}`]: json(200, {
      spec: { jobTemplate: { spec: broken } },
    }),
    [`GET ${jobsPath}/${jobName}`]: json(404, {}),
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    "--databases argument that is not JSON",
  );
});

test("names the call and the fix when the fixed Job body is not JSON", async () => {
  const { request: api } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: { status: 200, body: "<html>proxy</html>" },
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(
    `reading the backup job ${jobsPath}/${jobName} did not return JSON`,
  );
});

test("returns the existing Job when both its labels name this request, so a retry starts no second dump", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: jobFor(requestName, { succeeded: 1 }),
  });

  await expect(startBackupRun(api, requestObject())).resolves.toBe(jobName);
  expect(calls.some((call) => call.method === "POST")).toBe(false);
  expect(calls.some((call) => call.method === "DELETE")).toBe(false);
});

test("does not treat a Job that carries only the request label as this request's run", async () => {
  const labelled = jobFor(
    requestName,
    { active: 1 },
    {
      [requestLabel]: requestName,
    },
  );
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: labelled,
  });

  const outcome = startBackupRun(api, requestObject());

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow("request again once it finishes");
  expect(calls.some((call) => call.method === "POST")).toBe(false);
});

test("deletes a Job of another request whose conditions say Complete, before it creates this run", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${cronJobPath}`]: cronJob(),
    [`GET ${jobsPath}/${jobName}`]: jobFor("auth-old", finished),
    [`DELETE ${jobsPath}/${jobName}`]: json(200, {}),
    [`POST ${jobsPath}`]: json(201, {}),
  });

  await startBackupRun(api, requestObject());

  const order = calls.map((call) => call.method);
  expect(order.indexOf("DELETE")).toBeGreaterThan(-1);
  expect(order.indexOf("DELETE")).toBeLessThan(order.indexOf("POST"));
});

test("deletes a finished Job only by its uid, so a Job that replaced it between the read and the delete is not removed", async () => {
  const finishedJob = json(200, {
    metadata: {
      name: jobName,
      uid: "uid-old",
      labels: { [runLabel]: namespace, [requestLabel]: "auth-old" },
    },
    status: finished,
  });
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: finishedJob,
    [`DELETE ${jobsPath}/${jobName}`]: json(409, { message: "conflict" }),
  });

  const outcome = startBackupRun(api, requestObject());

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow(
    "request again once the pass reads it again",
  );
  const deleted = calls.find((call) => call.method === "DELETE");
  expect(deleted?.body).toMatchObject({
    preconditions: { uid: "uid-old" },
    propagationPolicy: "Background",
  });
  expect(calls.some((call) => call.method === "POST")).toBe(false);
});

test("refuses a Job of another request that has no conditions yet, because it is still active", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: jobFor("auth-old", {}),
  });

  const outcome = startBackupRun(api, requestObject());

  await expect(outcome).rejects.toThrow(Refusal);
  await expect(outcome).rejects.toThrow("request again once it finishes");
  expect(calls.some((call) => call.method === "DELETE")).toBe(false);
});

test("refuses while another request's Job of the same name is active", async () => {
  const { request: api, calls } = fakeApi({
    [`GET ${jobsPath}/${jobName}`]: jobFor("auth-old", { active: 1 }),
  });

  await expect(startBackupRun(api, requestObject())).rejects.toThrow(Refusal);
  expect(calls.some((call) => call.method === "POST")).toBe(false);
});

function lostRace(winner: ApiResponse): ApiRequest {
  const reads = [json(404, {}), winner];
  return async (method, path) => {
    if (method === "GET" && path === `${jobsPath}/${jobName}`) {
      return reads.shift()!;
    }
    if (method === "GET" && path === cronJobPath) {
      return cronJob();
    }
    return json(409, {});
  };
}

test("returns the name when the create loses to this request's own Job", async () => {
  await expect(
    startBackupRun(
      lostRace(jobFor(requestName, { active: 1 })),
      requestObject(),
    ),
  ).resolves.toBe(jobName);
});

test("refuses, naming the holder and the fix, when the create loses to another request's Job", async () => {
  const outcome = startBackupRun(
    lostRace(jobFor("auth-old", { active: 1 })),
    requestObject(),
  );

  await expect(outcome).rejects.toThrow(
    "the backup job kore-backup-daily-request-auth--nonprod is held by the request auth-old",
  );
  await expect(outcome).rejects.toThrow("request again once it finishes");
});
