import { describe, expect, test } from "vitest";
import { requestBackupAndWait } from "./backup-request-main.js";
import {
  deletesAfterLastGet,
  fakeClock,
  json,
  optionsWith,
  pauseMilliseconds,
  requestWithPhase,
  scripted,
  waitLimitMilliseconds,
} from "./backup-request-main-wait.fixtures.js";

describe("requestBackupAndWait keeps reading after a failed read", () => {
  test.each([
    { label: "answers 500", read: json(500, { message: "internal" }) },
    { label: "rejects", read: new Error("socket reset") },
    { label: "answers 408", read: json(408, { message: "slow" }) },
    { label: "answers 429", read: json(429, { message: "busy" }) },
    {
      label: "answers a status that is not an object",
      read: json(200, { status: 5 }),
    },
    { label: "answers a 200 body of null", read: json(200, null) },
    { label: "answers a 200 body that is an array", read: json(200, []) },
    { label: "answers a 200 body that is a number", read: json(200, 5) },
  ])(
    "keeps reading after a read that $label, then exits 0 on Succeeded",
    async ({ read }) => {
      const time = fakeClock();
      const { request, calls } = scripted([
        read,
        requestWithPhase("Succeeded"),
      ]);

      expect(await requestBackupAndWait(optionsWith(request, time))).toBe(0);
      expect(time.pause.mock.calls).toEqual([[pauseMilliseconds]]);
      expect(deletesAfterLastGet(calls)).toBe(true);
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
    expect(deletesAfterLastGet(calls)).toBe(true);
  });
});

describe("requestBackupAndWait keeps reading through a 404", () => {
  test("keeps reading through a 404 just after the create, because the request may not be visible yet", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([
      json(404, { message: "gone" }),
      requestWithPhase("Succeeded"),
    ]);

    expect(await requestBackupAndWait(optionsWith(request, time))).toBe(0);
    expect(time.pause).toHaveBeenCalledWith(pauseMilliseconds);
    expect(deletesAfterLastGet(calls)).toBe(true);
  });

  test("fails after the wait limit when every read answers 404, and names the last failure", async () => {
    const time = fakeClock();
    const { request, calls } = scripted([json(404, { message: "gone" })]);

    expect(await requestBackupAndWait(optionsWith(request, time))).toBe(1);
    expect(time.text()).toContain("no result after 90 minutes");
    expect(time.text()).toContain("the last read failed: the API answered 404");
    expect(deletesAfterLastGet(calls)).toBe(true);
  });
});

describe("requestBackupAndWait ends the wait at once on a 4xx read", () => {
  test.each([
    { label: "answers 400", read: json(400, { message: "bad path" }) },
    { label: "answers 403", read: json(403, { message: "forbidden" }) },
  ])(
    "ends the wait when a read $label, with one GET, no pause, the status in the error, and one DELETE",
    async ({ read }) => {
      const time = fakeClock();
      const { request, calls } = scripted([read]);

      expect(await requestBackupAndWait(optionsWith(request, time))).toBe(1);
      expect(calls.filter((call) => call.method === "GET")).toHaveLength(1);
      expect(time.pause).not.toHaveBeenCalled();
      expect(time.text()).toContain(`HTTP ${read.status}`);
      expect(deletesAfterLastGet(calls)).toBe(true);
    },
  );
});
