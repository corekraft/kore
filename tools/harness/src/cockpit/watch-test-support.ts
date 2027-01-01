import { vi } from "vitest";
import type { Outcome } from "./publish.js";
import { watchOf, type WatchInput } from "./watch.js";

export const LANES = "/host/lanes";
export const HOLD = `${LANES}/cockpit-post.hold`;
export const FACTORY = "cockpit-factory-post.yml";
export const LANE = "cockpit-lane-post.yml";
export const START = Date.parse("2026-03-04T10:00:00.000Z");
export const url = (id: number) =>
  `https://github.com/corekraft/kore/actions/runs/${id}`;

export interface Run {
  databaseId: number;
  workflow: string;
  status: string;
  conclusion: string;
  url: string;
  finishes: boolean;
  createdAt?: string;
}

interface Fake {
  now: number;
  sleeps: number;
  stopAfterSleeps: number;
  files: Set<string>;
  runs: Run[];
  logs: Map<number, string>;
  listFails: boolean;
  lateLogs: Map<number, string>;
  views: number;
  seen: number[];
  onList?: () => void;
}

const live = (fake: Fake) =>
  fake.runs.filter((run) => ["queued", "in_progress"].includes(run.status))
    .length;

const answered = (answer: string) =>
  `The ingest API answered with status ${answer}.\n`;

function ghOf(fake: Fake) {
  return async (_command: string, args: readonly string[]) => {
    if (args[1] === "view") {
      const id = Number(args[2]);
      const log = fake.logs.get(id) ?? "";
      fake.views += 1;
      const late = fake.lateLogs.get(id);
      if (late !== undefined) {
        fake.logs.set(id, late);
      }
      return { code: 0, stdout: log, stderr: "" };
    }
    if (fake.listFails) {
      return { code: 1, stdout: "", stderr: "not signed in" };
    }
    fake.onList?.();
    const workflow = args[args.indexOf("--workflow") + 1];
    const listed = fake.runs
      .filter((run) => run.workflow === workflow)
      .slice(0, 50)
      .map((run) => ({
        ...run,
        displayTitle: "cockpit-lane-post undercurrent",
      }));
    return { code: 0, stdout: JSON.stringify(listed), stderr: "" };
  };
}

function clockOf(fake: Fake) {
  return {
    now: () => new Date(fake.now),
    sleep: async (ms: number) => {
      fake.now += ms;
      fake.sleeps += 1;
      for (const run of fake.runs) {
        if (run.finishes && run.status === "in_progress") {
          run.status = "completed";
          run.conclusion = "success";
        }
      }
      if (fake.sleeps === fake.stopAfterSleeps) {
        fake.files.add(HOLD);
      }
    },
  };
}

function dispatchOf(fake: Fake) {
  return (workflow: string, answer: string | null = "202"): Outcome => {
    const databaseId = 100 + fake.runs.length;
    fake.runs.unshift({
      databaseId,
      workflow,
      status: "in_progress",
      conclusion: "",
      url: url(databaseId),
      finishes: true,
    });
    fake.logs.set(databaseId, answer === null ? "" : answered(answer));
    return { ok: true, stdout: `Dispatched ${workflow}.\n` };
  };
}

export function world(options: { stopAfterSleeps?: number } = {}) {
  const fake: Fake = {
    now: START,
    sleeps: 0,
    stopAfterSleeps: options.stopAfterSleeps ?? 2,
    files: new Set(),
    runs: [],
    logs: new Map(),
    listFails: false,
    lateLogs: new Map(),
    views: 0,
    seen: [],
  };
  const dispatch = dispatchOf(fake);
  const publish = {
    factory: vi.fn(async () => {
      fake.seen.push(fake.now);
      return dispatch(FACTORY);
    }),
    lane: vi.fn(async (_staleMs: number) => {
      fake.seen.push(fake.now);
      return dispatch(LANE);
    }),
  };
  const stdout: string[] = [];
  const stderr: string[] = [];
  const input: WatchInput = {
    pid: 4242,
    lanesDir: LANES,
    fs: { exists: async (path) => fake.files.has(path) },
    runner: { run: vi.fn(ghOf(fake)) },
    clock: clockOf(fake),
    publish,
    stdout: (text) => void stdout.push(text),
    stderr: (text) => void stderr.push(text),
  };
  return {
    input,
    publish,
    files: fake.files,
    stdout,
    stderr,
    seen: fake.seen,
    views: () => fake.views,
    now: () => fake.now,
    answersLater: (id: number, answer: string) =>
      void fake.lateLogs.set(id, answered(answer)),
    factoryAnswers: (answer: string | null) =>
      publish.factory.mockImplementationOnce(async () =>
        dispatch(FACTORY, answer),
      ),
    dispatch,
    live: () => live(fake),
    watch: () => watchOf(input),
    failListing: () => void (fake.listFails = true),
    log: (id: number, answer: string | null) =>
      void fake.logs.set(id, answer === null ? "" : answered(answer)),
    onList: (fn: () => void) => void (fake.onList = fn),
    add: (run: Partial<Run>) =>
      void fake.runs.unshift({
        databaseId: 1,
        workflow: LANE,
        status: "queued",
        conclusion: "",
        url: url(1),
        finishes: false,
        ...run,
      }),
  };
}
