import { describe, expect, test, vi } from "vitest";
import type { ApiRequest } from "./backup-freshness-store.js";
import { requestBackupAndWait } from "./backup-request-main.js";
import {
  deletesAfterLastGet,
  fakeClock,
  json,
  listPath,
  name,
  namespace,
  optionsWith,
  pauseMilliseconds,
  requestWithPhase,
  scripted,
  waitLimitMilliseconds,
} from "./backup-request-main-wait.fixtures.js";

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

    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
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

function rejectingDeleteOf(request: ApiRequest): ApiRequest {
  return vi.fn<ApiRequest>(async (method, path, body) => {
    if (method === "DELETE") {
      throw new Error("socket hang up");
    }
    return request(method, path, body);
  });
}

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
      const failing = how === "rejects" ? rejectingDeleteOf(request) : request;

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
    expect(deletesAfterLastGet(calls)).toBe(true);
  });
});
