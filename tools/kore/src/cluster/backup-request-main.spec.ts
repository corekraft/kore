import { describe, expect, test, vi } from "vitest";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import {
  requestBackupAndWait,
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

  test("deletes its request after the result, and exits 0 on Succeeded", async () => {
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
});

describe("requestBackupAndWait delete failures", () => {
  test.each([
    ["Succeeded", undefined, 0],
    ["Failed", "the backup job failed with the reason DeadlineExceeded", 1],
  ])(
    "prints the kubectl command to delete the request by hand when the delete fails, and exits 0 after Succeeded and 1 after Failed",
    async (phase, message, exitCode) => {
      const time = fakeClock();
      const { request } = scripted(
        [requestWithPhase(phase, message)],
        json(500, { message: "internal" }),
      );

      expect(await requestBackupAndWait(optionsWith(request, time))).toBe(
        exitCode,
      );
      expect(time.printed.join("\n")).toContain(
        `kubectl delete backuprequest ${name} -n ${namespace}`,
      );
    },
  );

  test.each([
    ["Succeeded", undefined, 0],
    ["Failed", "the backup job failed with the reason DeadlineExceeded", 1],
  ])(
    "keeps the wait's exit code when the delete rejects, and prints the kubectl command, after %s",
    async (phase, message, exitCode) => {
      const time = fakeClock();
      const { request } = scripted([requestWithPhase(phase, message)]);
      const rejecting = vi.fn<ApiRequest>(async (method, path, body) => {
        if (method === "DELETE") {
          throw new Error("socket hang up");
        }
        return request(method, path, body);
      });

      expect(await requestBackupAndWait(optionsWith(rejecting, time))).toBe(
        exitCode,
      );
      expect(time.printed.join("\n")).toContain(
        `kubectl delete backuprequest ${name} -n ${namespace}`,
      );
    },
  );

  test("names the request when the API answers with text that is not JSON, and exits 1", async () => {
    const time = fakeClock();
    const { request } = scripted([
      { status: 200, body: "<html>proxy error</html>" },
    ]);

    const exitCode = await requestBackupAndWait(optionsWith(request, time));

    expect(exitCode).toBe(1);
    expect(time.printed.join("\n")).toContain(
      "the request release-backup answered with text that is not JSON",
    );
  });
});
