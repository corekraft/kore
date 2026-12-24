import { describe, expect, it, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import { POST_GAP_MS } from "./lane-post.js";
import { watchOf, type WatchInput } from "./watch.js";
import type { Outcome } from "./publish.js";

const LANES = "/host/lanes";
const HOLD = `${LANES}/cockpit-post.hold`;
const FACTORY = "cockpit-factory-post.yml";
const LANE = "cockpit-lane-post.yml";
const START = Date.parse("2026-03-04T10:00:00.000Z");
const url = (id: number) =>
  `https://github.com/corekraft/kore/actions/runs/${id}`;

interface Run {
  databaseId: number;
  workflow: string;
  status: string;
  conclusion: string;
  url: string;
  finishes: boolean;
}

interface Fake {
  now: number;
  sleeps: number;
  stopAfterSleeps: number;
  files: Set<string>;
  runs: Run[];
  logs: Map<number, string>;
  listFails: boolean;
  seen: number[];
}

const live = (fake: Fake) =>
  fake.runs.filter((run) => ["queued", "in_progress"].includes(run.status))
    .length;

function ghOf(fake: Fake) {
  return async (_command: string, args: readonly string[]) => {
    if (args[1] === "view") {
      const log = fake.logs.get(Number(args[2])) ?? "";
      return { code: 0, stdout: log, stderr: "" };
    }
    if (fake.listFails) {
      return { code: 1, stdout: "", stderr: "not signed in" };
    }
    const workflow = args[args.indexOf("--workflow") + 1];
    const listed = fake.runs
      .filter((run) => run.workflow === workflow)
      .slice(0, 5)
      .map(({ databaseId, status, conclusion, url: link }) => ({
        databaseId,
        status,
        conclusion,
        url: link,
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
    fake.logs.set(
      databaseId,
      answer === null ? "" : `The ingest API answered with status ${answer}.\n`,
    );
    return { ok: true, stdout: `Dispatched ${workflow}.\n` };
  };
}

function world(options: { stopAfterSleeps?: number } = {}) {
  const fake: Fake = {
    now: START,
    sleeps: 0,
    stopAfterSleeps: options.stopAfterSleeps ?? 2,
    files: new Set(),
    runs: [],
    logs: new Map(),
    listFails: false,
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
    dispatch,
    live: () => live(fake),
    watch: () => watchOf(input),
    failListing: () => void (fake.listFails = true),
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

describe("the watch: when it stops", () => {
  it("prints its process id, then stops at once for a hold file", async () => {
    const watch = world();
    watch.files.add(HOLD);

    expect(await watch.watch()).toBe(0);
    expect(watch.stdout[0]).toContain("process 4242");
    expect(watch.publish.factory).not.toHaveBeenCalled();
  });

  it.each(["cockpit-post.hold", "merge.hold"])(
    "stops when %s is in the lanes folder",
    async (name) => {
      const watch = world();
      watch.files.add(`${LANES}/${name}`);

      expect(await watch.watch()).toBe(0);
      expect(watch.stdout.at(-1)).toContain(`${LANES}/${name}`);
    },
  );

  it("ends with status 1 and the run URL when the ingest answers other than 202", async () => {
    const watch = world();
    watch.publish.factory.mockImplementationOnce(async () =>
      watch.dispatch(FACTORY, "500"),
    );

    expect(await watch.watch()).toBe(1);
    expect(watch.stderr.join("")).toContain(url(100));
    expect(watch.stderr.join("")).toContain("status 500");
    expect(watch.publish.lane).not.toHaveBeenCalled();
  });

  it("goes on when a finished run's log has no ingest answer", async () => {
    const watch = world({ stopAfterSleeps: 3 });
    watch.publish.factory.mockImplementationOnce(async () =>
      watch.dispatch(FACTORY, null),
    );

    expect(await watch.watch()).toBe(0);
    expect(watch.publish.lane).toHaveBeenCalled();
  });
});

describe("the watch: what it posts", () => {
  it("posts the top line, then the lane row, with the 30 minute rule", async () => {
    const watch = world();

    expect(await watch.watch()).toBe(0);
    expect(watch.publish.factory.mock.invocationCallOrder[0]).toBeLessThan(
      watch.publish.lane.mock.invocationCallOrder[0]!,
    );
    expect(watch.publish.lane).toHaveBeenCalledWith(1_800_000);
  });

  it("waits POST_GAP_MS, that is 4 minutes, between two posts of one kind", async () => {
    const watch = world({ stopAfterSleeps: 6 });

    await watch.watch();
    expect(POST_GAP_MS).toBe(240_000);
    expect(watch.seen[2]! - watch.seen[0]!).toBeGreaterThanOrEqual(POST_GAP_MS);
    expect(watch.seen[3]! - watch.seen[1]!).toBeGreaterThanOrEqual(POST_GAP_MS);
  });

  it("waits until a dispatched run finishes before the other post", async () => {
    const watch = world({ stopAfterSleeps: 3 });
    const liveAtLane: number[] = [];
    watch.publish.lane.mockImplementationOnce(async () => {
      liveAtLane.push(watch.live());
      return { ok: true, stdout: "" };
    });

    await watch.watch();
    expect(liveAtLane).toEqual([0]);
  });

  it("dispatches nothing while a run of either post workflow is queued", async () => {
    const watch = world();
    watch.add({ workflow: LANE, status: "queued" });

    expect(await watch.watch()).toBe(0);
    expect(watch.publish.factory).not.toHaveBeenCalled();
    expect(watch.publish.lane).not.toHaveBeenCalled();
    expect(watch.stdout.join("")).toContain(url(1));
  });

  it("does not end at a refusal of a post", async () => {
    const watch = world({ stopAfterSleeps: 3 });
    watch.publish.factory.mockResolvedValueOnce({
      ok: false,
      stderr: ["refused for the gap\n"],
    });

    expect(await watch.watch()).toBe(0);
    expect(watch.stderr).toEqual(["refused for the gap\n"]);
    expect(watch.publish.factory.mock.calls.length).toBeGreaterThan(1);
  });

  it("skips a post when gh cannot list the runs, and goes on", async () => {
    const watch = world();
    watch.failListing();

    expect(await watch.watch()).toBe(0);
    expect(watch.publish.factory).not.toHaveBeenCalled();
    expect(watch.stderr[0]).toContain("gh could not list the runs");
  });
});

describe("a post that throws", () => {
  it("prints the reason of a command error, and the watch goes on", async () => {
    const watch = world({ stopAfterSleeps: 3 });
    watch.publish.factory.mockRejectedValueOnce(
      new CommandError("git did not answer in time."),
    );

    expect(await watch.watch()).toBe(0);
    expect(watch.stderr).toContain("git did not answer in time.\n");
    expect(watch.publish.lane).toHaveBeenCalled();
  });

  it("does not hide any other error", async () => {
    const watch = world();
    watch.publish.factory.mockRejectedValueOnce(new Error("disk full"));

    await expect(watch.watch()).rejects.toThrow("disk full");
  });
});
