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
  lateLogs: Map<number, string>;
  views: number;
  seen: number[];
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

function world(options: { stopAfterSleeps?: number } = {}) {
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
  it.each(["cockpit-post.hold", "merge.hold"])(
    "prints its process id, then stops at once when %s is in the lanes folder",
    async (name) => {
      const watch = world();
      watch.files.add(`${LANES}/${name}`);

      expect(await watch.watch()).toBe(0);
      expect(watch.stdout[0]).toContain("process 4242");
      expect(watch.stdout.at(-1)).toContain(`${LANES}/${name}`);
      expect(watch.publish.factory).not.toHaveBeenCalled();
    },
  );

  it("ends with status 1 and the run URL when the ingest answers other than 202", async () => {
    const watch = world();
    watch.factoryAnswers("500");

    expect(await watch.watch()).toBe(1);
    expect(watch.stderr.join("")).toContain(url(100));
    expect(watch.stderr.join("")).toContain("status 500");
    expect(watch.publish.lane).not.toHaveBeenCalled();
  });
});

describe("an answer that the watch did not read", () => {
  it("stops the watch after 3 failed reads, with nothing posted in between", async () => {
    const watch = world({ stopAfterSleeps: 100 });
    watch.factoryAnswers(null);

    expect(await watch.watch()).toBe(1);
    expect(watch.publish.factory).toHaveBeenCalledTimes(1);
    expect(watch.publish.lane).not.toHaveBeenCalled();
    expect(watch.views()).toBe(3);
    expect(watch.now() - START).toBeGreaterThanOrEqual(2 * POST_GAP_MS);
    const cause = `The run ${url(100)} has no ingest answer; its conclusion is success.`;
    const holds = (read: number) =>
      `${cause} The watch posts nothing until this answer is read, and reads it again at its next turn (failed read ${read} of 3). To read it yourself, run \`gh run view 100 --log-failed\`.\n`;
    expect(watch.stderr).toEqual([
      holds(1),
      holds(2),
      `${cause} The answer was not read in 3 reads, so the watch stops. Read it with \`gh run view 100 --log-failed\` and fix the cause. When that run did not answer 202, or its answer stays unreadable, post once by hand with \`harness cockpit factory-publish\`. Then start the watch again.\n`,
    ]);
  });

  it.each([
    ["202", 0, 1, 8],
    ["500", 1, 0, 100],
  ])(
    "takes a later read that says %s",
    async (answer, status, lanePosts, stopAfterSleeps) => {
      const watch = world({ stopAfterSleeps });
      watch.factoryAnswers(null);
      watch.answersLater(100, answer);

      expect(await watch.watch()).toBe(status);
      expect(watch.publish.lane.mock.calls.length >= 1).toBe(lanePosts === 1);
    },
  );

  it("is looked for after a dispatch that did not answer, with nothing posted", async () => {
    const watch = world({ stopAfterSleeps: 200 });
    watch.publish.factory.mockResolvedValueOnce({
      ok: false,
      stderr: ["the workflow may or may not be dispatched\n"],
      maybeDispatched: true,
    });

    expect(await watch.watch()).toBe(1);
    expect(watch.publish.factory).toHaveBeenCalledTimes(1);
    expect(watch.publish.lane).not.toHaveBeenCalled();
    expect(watch.stderr.at(-1)).toContain(
      `The answer was not read in 3 reads, so the watch stops. Read it with \`gh run list --workflow ${FACTORY}\``,
    );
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
