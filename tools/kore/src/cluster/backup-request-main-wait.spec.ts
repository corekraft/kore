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
  gets: (ApiResponse | Error)[],
  deleteResponse = json(200, {}),
  postResponse: ApiResponse | Error = json(201, {}),
) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  let next = 0;
  const request = vi.fn<ApiRequest>(async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === "POST" && path === listPath) {
      if (postResponse instanceof Error) {
        throw postResponse;
      }
      return postResponse;
    }
    if (method === "DELETE" && path === requestPath) {
      return deleteResponse;
    }
    if (method === "GET" && path === requestPath) {
      const response = gets[Math.min(next, gets.length - 1)];
      next += 1;
      if (response instanceof Error) {
        throw response;
      }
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
    text: () => printed.join("\n"),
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
    "exits 1 after the phase %s, and prints the reason",
    async (phase, message) => {
      const time = fakeClock();
      const { request, calls } = scripted([requestWithPhase(phase, message)]);

      const exitCode = await requestBackupAndWait(optionsWith(request, time));

      expect(exitCode).toBe(1);
      expect(time.text()).toContain(message);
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
    expect(time.text()).toContain("no result after 90 minutes");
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
  test("refuses a name another request holds, sends only the POST, and says how to recover", async () => {
    const time = fakeClock();
    const { request, calls } = scripted(
      [requestWithPhase("Succeeded")],
      json(200, {}),
      json(409, { message: "already exists" }),
    );

    const exitCode = await requestBackupAndWait(optionsWith(request, time));

    expect(exitCode).toBe(1);
    expect(time.text()).toContain("another request holds the name");
    expect(time.text()).toContain("touches nothing");
    expect(time.text()).toContain("give this run a new request name");
    expect(calls.map((call) => call.method)).toEqual(["POST"]);
  });

  test.each([
    { failure: "answers 500", post: json(500, { message: "internal" }) },
    { failure: "rejects", post: new Error("socket reset") },
  ])(
    "prints the kubectl delete line when the create $failure, sends only the POST, and exits 1",
    async ({ post }) => {
      const time = fakeClock();
      const { request, calls } = scripted(
        [requestWithPhase("Succeeded")],
        json(200, {}),
        post,
      );

      const exitCode = await requestBackupAndWait(optionsWith(request, time));

      expect(exitCode).toBe(1);
      expect(time.text()).toContain("the request may exist");
      expect(time.text()).toContain(
        `kubectl delete backuprequest ${name} -n ${namespace}`,
      );
      expect(calls.map((call) => call.method)).toEqual(["POST"]);
    },
  );
});

describe("requestBackupAndWait reads", () => {
  test.each([
    { label: "answers 500", read: json(500, { message: "internal" }) },
    { label: "rejects", read: new Error("socket reset") },
  ])(
    "keeps reading after a read that $label, then exits 0 on Succeeded",
    async ({ read }) => {
      const time = fakeClock();
      const { request, calls } = scripted([
        read,
        requestWithPhase("Succeeded"),
      ]);

      expect(await requestBackupAndWait(optionsWith(request, time))).toBe(0);
      expect(time.pause).toHaveBeenCalledWith(pauseMilliseconds);
      expect(calls.at(-1)?.method).toBe("DELETE");
    },
  );

  test("fails after the wait limit when every read answers 500, and names the last failure", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([json(500, { message: "internal" })]);

    expect(await requestBackupAndWait(optionsWith(request, time))).toBe(1);
    const waited = time.pause.mock.calls.length * pauseMilliseconds;
    expect(waited).toBeGreaterThanOrEqual(waitLimitMilliseconds);
    expect(time.text()).toContain("no result after 90 minutes");
    expect(time.text()).toContain("the last read failed: the API answered 500");
    expect(calls.at(-1)?.method).toBe("DELETE");
  });

  test("keeps reading through a 404 just after the create, because the request may not be visible yet", async () => {
    const time = fakeClock();
    const { request } = scripted([
      json(404, { message: "gone" }),
      requestWithPhase("Succeeded"),
    ]);

    expect(await requestBackupAndWait(optionsWith(request, time))).toBe(0);
    expect(time.pause).toHaveBeenCalledWith(pauseMilliseconds);
  });
});

describe("requestBackupAndWait delete failures", () => {
  const deadline = "the backup job failed with the reason DeadlineExceeded";
  test.each([
    ["Succeeded", undefined, "answers 500", 0],
    ["Failed", deadline, "answers 500", 1],
    ["Succeeded", undefined, "rejects", 0],
    ["Failed", deadline, "rejects", 1],
  ])(
    "prints the kubectl command when the delete fails, and exits 0 after Succeeded and 1 after Failed, whether the delete answers or rejects",
    async (phase, message, how, exitCode) => {
      const time = fakeClock();
      const { request } = scripted(
        [requestWithPhase(phase, message)],
        json(500, { message: "internal" }),
      );
      const failing =
        how === "rejects"
          ? vi.fn<ApiRequest>(async (method, path, body) => {
              if (method === "DELETE") {
                throw new Error("socket hang up");
              }
              return request(method, path, body);
            })
          : request;

      expect(await requestBackupAndWait(optionsWith(failing, time))).toBe(
        exitCode,
      );
      expect(time.text()).toContain(
        `kubectl delete backuprequest ${name} -n ${namespace}`,
      );
    },
  );

  test("keeps waiting on a 200 answer that is not JSON, and deletes only after the limit", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([
      { status: 200, body: "<html>proxy error</html>" },
    ]);

    expect(await requestBackupAndWait(optionsWith(request, time))).toBe(1);
    expect(
      time.pause.mock.calls.length * pauseMilliseconds,
    ).toBeGreaterThanOrEqual(waitLimitMilliseconds);
    expect(time.text()).toContain("answered with text that is not JSON");
    expect(calls.at(-1)?.method).toBe("DELETE");
  });
});
