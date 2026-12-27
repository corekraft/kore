import { describe, expect, it } from "vitest";
import { BASE, fakeGh, REPO, timedRun } from "./run-measure-fixtures.js";
import { measureRuns } from "./run-measure.js";

const NOW = new Date(BASE + 86_400_000);

describe("measureRuns: the runs of the last 24 hours, by workflow", () => {
  it("gives the window, the runs and the calls, and each workflow's totals from the run list", async () => {
    const gh = fakeGh({
      runs: [
        timedRun(1, "check.yml", 100, { queue: 120, wall: 600 }),
        timedRun(2, "check.yml", 200, { queue: 60, wall: 600, attempt: 2 }),
        timedRun(3, "integration.yml", 400, { queue: 60, wall: 600 }),
      ],
    });
    expect(await measureRuns(gh.runner, { repo: REPO, now: NOW })).toEqual({
      ok: true,
      value: {
        window: {
          since: "2026-12-19T12:00:00Z",
          until: "2026-12-20T12:00:00Z",
        },
        ghCalls: 2,
        listCalls: 1,
        runs: 3,
        workflows: [
          expect.objectContaining({
            workflow: "check.yml",
            runs: 2,
            reruns: 1,
            measured: 1,
            queueSecondsTotal: 120,
            wallMinutes: 10,
          }),
          expect.objectContaining({
            workflow: "integration.yml",
            runs: 1,
            reruns: 0,
            measured: 1,
            queueSecondsTotal: 60,
            wallMinutes: 10,
          }),
        ],
      },
    });
  });

  it("gives no workflows and no runs for a window with no pull request runs", async () => {
    const gh = fakeGh({ runs: [] });
    expect(await measureRuns(gh.runner, { repo: REPO, now: NOW })).toEqual({
      ok: true,
      value: expect.objectContaining({
        ghCalls: 2,
        listCalls: 1,
        runs: 0,
        workflows: [],
      }),
    });
  });
});

describe("measureRuns: refusals", () => {
  it("refuses a repository name that is not owner and name, before any gh call", async () => {
    const gh = fakeGh();
    expect(await measureRuns(gh.runner, { repo: "kore", now: NOW })).toEqual({
      ok: false,
      message: expect.stringContaining(
        'No repository named "kore". Pass owner/name',
      ),
    });
    expect(gh.calls()).toHaveLength(0);
  });

  it("passes on the refusal when gh cannot list the runs, with the sign-in hint", async () => {
    const gh = fakeGh({ failRuns: "HTTP 500 Server Error" });
    expect(await measureRuns(gh.runner, { repo: REPO, now: NOW })).toEqual({
      ok: false,
      message: expect.stringContaining("gh auth status"),
    });
  });
});
