import { describe, expect, it } from "vitest";
import {
  BASE,
  fakeGh,
  REPO,
  timedJob,
  timedRun,
} from "./run-measure-fixtures.js";
import { measureJobs } from "./run-measure-jobs.js";

const NOW = new Date(BASE + 86_400_000);
const noSleep = async () => undefined;

const frame = [
  timedRun(1, "check.yml", 100, { queue: 60, wall: 600 }),
  timedRun(2, "check.yml", 200, { queue: 60, wall: 600 }),
  timedRun(3, "integration.yml", 300, { queue: 60, wall: 600 }),
];

const jobCallsOf = (gh: ReturnType<typeof fakeGh>) =>
  gh
    .calls()
    .filter(([, args]) => String(args[1]).endsWith("/jobs?per_page=100"));

describe("measureJobs: queue wait and runner minutes by workflow and job", () => {
  it("gives the queue wait and the runner minutes of each job, from the sampled runs", async () => {
    const gh = fakeGh({
      runs: frame,
      jobs: {
        1: [
          timedJob("unit", 100, { queue: 120, run: 600 }),
          timedJob("lint", 100, { queue: 0, run: 61 }),
        ],
        2: [timedJob("unit", 200, { queue: 300, run: 900 })],
        3: [timedJob("integration", 300, { queue: 60, run: 600 })],
      },
    });
    expect(
      await measureJobs(gh.runner, { repo: REPO, now: NOW, sleep: noSleep }),
    ).toEqual({
      ok: true,
      value: expect.objectContaining({
        sampledRuns: 3,
        jobCalls: 3,
        totals: [
          {
            workflow: "check.yml",
            job: "lint",
            jobs: 1,
            queueSecondsTotal: 0,
            queueSecondsMax: 0,
            runnerMinutes: 2,
          },
          {
            workflow: "check.yml",
            job: "unit",
            jobs: 2,
            queueSecondsTotal: 420,
            queueSecondsMax: 300,
            runnerMinutes: 25,
          },
          {
            workflow: "integration.yml",
            job: "integration",
            jobs: 1,
            queueSecondsTotal: 60,
            queueSecondsMax: 60,
            runnerMinutes: 10,
          },
        ],
      }),
    });
  });

  it("leaves a skipped job out of the measure", async () => {
    const gh = fakeGh({
      runs: [frame[0]!],
      jobs: {
        1: [timedJob("deploy", 100, { queue: 0, run: 0, skipped: true })],
      },
    });
    expect(
      await measureJobs(gh.runner, { repo: REPO, now: NOW, sleep: noSleep }),
    ).toEqual({ ok: true, value: expect.objectContaining({ totals: [] }) });
  });
});

describe("measureJobs: the sample and the pace of its calls", () => {
  it("asks for the jobs of each sampled run, one call each, two seconds apart", async () => {
    const gh = fakeGh({ runs: frame });
    const pauses: number[] = [];
    await measureJobs(gh.runner, {
      repo: REPO,
      now: NOW,
      sleep: async (ms) => {
        pauses.push(ms);
      },
    });
    expect(jobCallsOf(gh)).toHaveLength(3);
    expect(pauses).toEqual([2000, 2000]);
  });

  it("samples at most 100 runs, so it makes at most 100 jobs calls", async () => {
    const many = Array.from({ length: 150 }, (_, index) =>
      timedRun(index + 1, "check.yml", index * 10, { queue: 60, wall: 600 }),
    );
    const got = await measureJobs(fakeGh({ runs: many }).runner, {
      repo: REPO,
      now: NOW,
      sleep: noSleep,
    });
    expect(got).toEqual({
      ok: true,
      value: expect.objectContaining({ sampledRuns: 100, jobCalls: 100 }),
    });
  });
});

describe("measureJobs: refusals before and during the jobs calls", () => {
  it("refuses before any jobs call when the calls would leave fewer than the reserve", async () => {
    const many = Array.from({ length: 150 }, (_, index) =>
      timedRun(index + 1, "check.yml", index * 10, { queue: 60, wall: 600 }),
    );
    const gh = fakeGh({ remaining: 1580, runs: many });
    expect(
      await measureJobs(gh.runner, { repo: REPO, now: NOW, sleep: noSleep }),
    ).toEqual({
      ok: false,
      message: expect.stringContaining("at most 100 job calls"),
    });
    expect(jobCallsOf(gh)).toHaveLength(0);
  });

  it("refuses a run whose jobs fill a page, rather than read part of them", async () => {
    const full = Array.from({ length: 100 }, (_, index) =>
      timedJob(`job-${index}`, 100, { queue: 0, run: 60 }),
    );
    expect(
      await measureJobs(
        fakeGh({ runs: [frame[0]!], jobs: { 1: full } }).runner,
        { repo: REPO, now: NOW, sleep: noSleep },
      ),
    ).toEqual({
      ok: false,
      message: expect.stringContaining("a full page of 100"),
    });
  });

  it("refuses with the sign-in hint when gh cannot read the jobs of a run", async () => {
    expect(
      await measureJobs(
        fakeGh({ runs: [frame[0]!], failJobs: "HTTP 404 Not Found" }).runner,
        { repo: REPO, now: NOW, sleep: noSleep },
      ),
    ).toEqual({
      ok: false,
      message: expect.stringContaining("gh auth status"),
    });
  });
});
