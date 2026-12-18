import { describe, expect, test, vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import {
  clientInputs,
  requestBackupAndWait,
  runClientCommand,
  type ClientOptions,
} from "./backup-request-main.js";

const namespace = "auth--nonprod";
const name = "release-backup";
const requestPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests/${name}`;
const listPath = `/apis/backup.kore.dev/v1alpha1/namespaces/${namespace}/backuprequests`;
const waitLimitMilliseconds = 90 * 60 * 1000;
const pauseMilliseconds = 30 * 1000;

function json(status: number, body: unknown): ApiResponse {
  return { status, body: JSON.stringify(body) };
}

function requestWithPhase(phase: string, message?: string): ApiResponse {
  return json(200, {
    metadata: { name, namespace },
    status: message === undefined ? { phase } : { phase, message },
  });
}

function scripted(
  gets: ApiResponse[],
  deleteResponse = json(200, {}),
  postResponse = json(201, {}),
) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  let next = 0;
  const request = vi.fn<ApiRequest>(async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === "POST" && path === listPath) {
      return postResponse;
    }
    if (method === "DELETE" && path === requestPath) {
      return deleteResponse;
    }
    if (method === "GET" && path === requestPath) {
      const response = gets[Math.min(next, gets.length - 1)];
      next += 1;
      return response ?? json(404, {});
    }
    return json(404, { message: "not found" });
  });
  return { request, calls };
}

function fakeClock() {
  let now = Date.parse("2026-12-18T10:00:00Z");
  const printed: string[] = [];
  const pause = vi.fn(async (milliseconds: number) => {
    now += milliseconds;
  });
  return {
    pause,
    printed,
    clock: () => now,
    print: (line: string) => {
      printed.push(line);
    },
  };
}

function optionsWith(
  request: ApiRequest,
  time: ReturnType<typeof fakeClock>,
): ClientOptions {
  return {
    namespace,
    name,
    clusters: ["auth-cluster"],
    request,
    now: time.clock,
    pause: time.pause,
    print: time.print,
  };
}

describe("requestBackupAndWait", () => {
  test.each([
    [
      "Failed",
      "the backup job failed with the reason DeadlineExceeded: read the Job's logs, then run the release again",
    ],
    [
      "Refused",
      "the request waits behind an earlier request: request again once it finishes",
    ],
  ])(
    "exits 1 on Failed and on Refused, and prints the reason",
    async (phase, message) => {
      const time = fakeClock();
      const { request, calls } = scripted([requestWithPhase(phase, message)]);

      const exitCode = await requestBackupAndWait(optionsWith(request, time));

      expect(exitCode).toBe(1);
      expect(time.printed.join("\n")).toContain(message);
      expect(calls.some((call) => call.method === "DELETE")).toBe(true);
    },
  );

  test("exits 0 on Succeeded, and deletes its request first", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([requestWithPhase("Succeeded")]);

    const exitCode = await requestBackupAndWait(optionsWith(request, time));

    expect(exitCode).toBe(0);
    const deleteIndex = calls.findIndex((call) => call.method === "DELETE");
    expect(deleteIndex).toBeGreaterThan(-1);
    expect(deleteIndex).toBe(calls.length - 1);
  });

  test("keeps waiting on Started, then fails after 90 minutes with no result", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([requestWithPhase("Started")]);

    const exitCode = await requestBackupAndWait(optionsWith(request, time));

    expect(exitCode).toBe(1);
    expect(time.pause).toHaveBeenCalledWith(pauseMilliseconds);
    const waited = time.pause.mock.calls.length * pauseMilliseconds;
    expect(waited).toBeGreaterThanOrEqual(waitLimitMilliseconds);
    expect(time.printed.join("\n")).toContain("no result after 90 minutes");
    expect(calls.some((call) => call.method === "DELETE")).toBe(true);
  });

  test("creates one BackupRequest in its own namespace, with the cluster list", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([requestWithPhase("Succeeded")]);

    await requestBackupAndWait(optionsWith(request, time));

    const created = calls.find((call) => call.method === "POST");
    expect(created?.path).toBe(listPath);
    expect(created?.body).toMatchObject({
      metadata: { name, namespace },
      spec: { clusters: ["auth-cluster"] },
    });
  });

  test("uses only the get, create and delete verbs on the request, and never a Secret", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([requestWithPhase("Succeeded")]);

    await requestBackupAndWait(optionsWith(request, time));

    expect(calls.map((call) => call.method).sort()).toEqual([
      "DELETE",
      "GET",
      "POST",
    ]);
    expect(calls.every((call) => !call.path.includes("/secrets"))).toBe(true);
  });
});

describe("requestBackupAndWait refusals", () => {
  test("refuses a name another request holds, deletes nothing, and says how to recover", async () => {
    const time = fakeClock();
    const { request, calls } = scripted(
      [requestWithPhase("Succeeded")],
      json(200, {}),
      json(409, { message: "already exists" }),
    );

    const exitCode = await requestBackupAndWait(optionsWith(request, time));

    expect(exitCode).toBe(1);
    expect(time.printed.join("\n")).toContain("another request holds the name");
    expect(time.printed.join("\n")).toContain("touches nothing");
    expect(time.printed.join("\n")).toContain(
      "give this run a new request name",
    );
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  test("deletes nothing when the create fails", async () => {
    const time = fakeClock();
    const { request, calls } = scripted(
      [requestWithPhase("Succeeded")],
      json(200, {}),
      json(500, { message: "internal" }),
    );

    const exitCode = await requestBackupAndWait(optionsWith(request, time));

    expect(exitCode).toBe(1);
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  test("prints the kubectl command to delete the request by hand when the delete fails", async () => {
    const time = fakeClock();
    const { request } = scripted(
      [requestWithPhase("Succeeded")],
      json(500, { message: "internal" }),
    );

    await requestBackupAndWait(optionsWith(request, time));

    expect(time.printed.join("\n")).toContain(
      `kubectl delete backuprequest ${name} -n ${namespace}`,
    );
  });

  test("refuses a second send of the same request, and deletes nothing on that send", async () => {
    const time = fakeClock();
    const first = scripted([requestWithPhase("Succeeded")]);
    await requestBackupAndWait(optionsWith(first.request, time));

    const second = scripted(
      [requestWithPhase("Succeeded")],
      json(200, {}),
      json(409, { message: "already exists" }),
    );
    const exitCode = await requestBackupAndWait(
      optionsWith(second.request, time),
    );

    expect(exitCode).toBe(1);
    expect(second.calls.some((call) => call.method === "DELETE")).toBe(false);
  });
});

describe("runClientCommand", () => {
  test("prints the fix and exits 1 when an input is missing, and sends no request", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([requestWithPhase("Succeeded")]);

    const exitCode = await runClientCommand(
      ["--request", name],
      {},
      { request, now: time.clock, pause: time.pause, print: time.print },
    );

    expect(exitCode).toBe(1);
    expect(time.printed.join("\n")).toContain(
      "No namespace given. Pass --namespace or set KORE_BACKUP_NAMESPACE",
    );
    expect(calls).toHaveLength(0);
  });
});

describe("clientInputs", () => {
  test("reads the namespace, the request name and the clusters from arguments", () => {
    expect(
      clientInputs(
        [
          "--namespace",
          namespace,
          "--request",
          name,
          "--clusters",
          "auth-cluster,billing-cluster",
        ],
        {},
      ),
    ).toEqual({
      namespace,
      name,
      clusters: ["auth-cluster", "billing-cluster"],
    });
  });

  test("falls back to the environment when an argument is absent", () => {
    expect(
      clientInputs([], {
        KORE_BACKUP_NAMESPACE: namespace,
        KORE_BACKUP_REQUEST: name,
        KORE_BACKUP_CLUSTERS: "auth-cluster",
      }),
    ).toEqual({ namespace, name, clusters: ["auth-cluster"] });
  });

  test("refuses to start with no namespace, and names the flag and the variable", () => {
    expect(() => clientInputs(["--request", name], {})).toThrow(
      "No namespace given. Pass --namespace or set KORE_BACKUP_NAMESPACE to the namespace of the release.",
    );
  });
});
