import { describe, expect, it, vi } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-post.js";
import { checkedLaneRecordOf } from "./lane-publish.js";

vi.mock("./lane-publish.js", () => ({ checkedLaneRecordOf: vi.fn() }));

const START = Date.parse("2026-03-04T10:00:00.000Z");
const MINUTE = 60_000;
const HOST = "/host/.kore/locks";
const STAMP = `${HOST}/cockpit-lane-posted-at`;
const OLD = `${HOST}/cockpit-lane-post.lock.${START}`;
const FLAGS = "/repo/infra/environments/nonprod/flags/undercurrent.json";
const ON = JSON.stringify({
  flags: { "undercurrent.cockpit-lane-publish": true },
});

const iso = (at: number) => new Date(at).toISOString();
const done = (code = 0, stdout = "") => ({ code, stdout, stderr: "" });

function fsOf(files: Map<string, string>) {
  return {
    exists: async (path: string) => files.has(path),
    readFile: async (path: string) => files.get(path)!,
    writeFile: async (path: string, text: string) => void files.set(path, text),
    createFile: async (path: string, text: string) => {
      if (files.has(path)) {
        throw Object.assign(new Error("exists"), { code: "EEXIST" });
      }
      files.set(path, text);
    },
    readdir: async (directory: string) =>
      [...files.keys()]
        .filter((path) => path.startsWith(`${directory}/`))
        .map((path) => path.slice(directory.length + 1)),
    remove: async (path: string) => void files.delete(path),
  };
}

interface HostState {
  at: number;
  nextId: number;
  runs: unknown[];
}

function runnerOf(state: HostState, workflow: () => Promise<unknown>) {
  return {
    run: async (_command: string, args: readonly string[]) => {
      if (args[0] === "api") {
        return done(0, ON);
      }
      if (args[0] === "run" && args[1] === "list") {
        return done(0, JSON.stringify(state.runs));
      }
      if (args[0] === "run" && args[1] === "view") {
        return done(0, "The ingest API answered with status 202.");
      }
      if (args[0] === "workflow") {
        const result = (await workflow()) as {
          code: number;
          stdout: string;
          stderr: string;
        };
        if (result.code === 0) {
          const databaseId = state.nextId++;
          state.runs.unshift({
            databaseId,
            status: "completed",
            conclusion: "success",
            url: `https://github.com/corekraft/kore/actions/runs/${databaseId}`,
            displayTitle: "cockpit-lane-post undercurrent",
            createdAt: iso(state.at),
          });
        }
        return result;
      }
      return workflow();
    },
  };
}

function host(files = new Map<string, string>()) {
  vi.mocked(checkedLaneRecordOf).mockResolvedValue({
    ok: true,
    record: {} as never,
    notices: [],
  });
  files.set(FLAGS, ON);
  const dispatched = vi.fn(async () => done());
  const state: HostState = { at: START, nextId: 101, runs: [] };
  const locks = () =>
    [...files.keys()].filter((path) => path.includes(".lock"));
  const runAt = (at: number, workflow: () => Promise<unknown> = dispatched) => {
    state.at = at;
    const input = {
      fs: fsOf(files),
      runner: runnerOf(state, workflow),
      clock: { now: () => new Date(at), sleep: async () => undefined },
      env: { HOME: "/host" },
      root: "/repo",
      dryRun: false,
    } as unknown as LanePublishInput;
    return lanePublishOf(input);
  };
  return { files, dispatched, locks, runAt };
}

async function stoppedAt(at: number) {
  const lane = host();
  const neverAnswers = vi.fn(() => new Promise<never>(() => undefined));
  void lane.runAt(at, neverAnswers);
  await vi.waitFor(() => expect(neverAnswers).toHaveBeenCalled());
  return lane;
}

const held = (path: string, since: number) => ({
  ok: false,
  stderr: [
    `Nothing is dispatched: the lock file ${path} exists, so a lane post runs or a stopped one left the file. A run after ${iso(since + 30 * MINUTE)} takes the lock over by itself. Before that time, it is safe to delete ${path} when no other lane-publish run and no cockpit watch is active on this host. A stopped run may have posted and not written its time, so after a delete also wait 4 minutes after that run. Then run the command again.\n`,
  ],
});

describe("one lane post at a time on a host", () => {
  it("refuses while another run holds a lock, keeps it, and says when it ends and when to delete it", async () => {
    const lane = host(new Map([[OLD, iso(START)]]));

    expect(await lane.runAt(START + MINUTE)).toEqual(held(OLD, START));
    expect(lane.dispatched).not.toHaveBeenCalled();
    expect(lane.locks()).toEqual([OLD]);
  });

  it("dispatches once when two posts start together", async () => {
    const lane = host();

    const both = await Promise.all([lane.runAt(START), lane.runAt(START)]);

    expect(both.filter((each) => each.ok)).toHaveLength(1);
    expect(lane.dispatched).toHaveBeenCalledTimes(1);
  });

  it("dispatches at most once when two posts start a millisecond apart, and the next one posts", async () => {
    const lane = host();

    await Promise.all([lane.runAt(START), lane.runAt(START + 1)]);
    const inRace = lane.dispatched.mock.calls.length;

    expect(inRace).toBeLessThanOrEqual(1);
    expect(lane.locks()).toEqual([]);
    expect((await lane.runAt(START + 11 * MINUTE)).ok).toBe(true);
  });

  it.each([
    ["a dispatch", done(), undefined],
    ["a failed dispatch", done(1), undefined],
    ["a post that is too early", done(), iso(START - MINUTE)],
  ])("leaves no lock file after %s", async (_case, answer, last) => {
    const lane = host(new Map(last === undefined ? [] : [[STAMP, last]]));

    await lane.runAt(START, async () => answer);

    expect(lane.locks()).toEqual([]);
  });
});

describe("a lane post that was stopped while it held the lock", () => {
  it("is refused for 30 minutes and then run again with no manual repair", async () => {
    const lane = await stoppedAt(START);

    expect(await lane.runAt(START + 30 * MINUTE - 1)).toEqual(held(OLD, START));
    expect((await lane.runAt(START + 30 * MINUTE)).ok).toBe(true);
    expect(lane.dispatched).toHaveBeenCalledTimes(1);
    expect(lane.locks()).toEqual([]);
  });

  it("is taken over by at most one of two runs that find the old lock", async () => {
    const lane = await stoppedAt(START);

    await Promise.all([
      lane.runAt(START + 31 * MINUTE),
      lane.runAt(START + 31 * MINUTE + 1),
    ]);

    expect(lane.dispatched.mock.calls.length).toBeLessThanOrEqual(1);
    expect(lane.locks()).toEqual([]);
  });
});

describe("a dispatch that gh does not answer", () => {
  it("records the time of the try, so that no second post follows within 4 minutes", async () => {
    const lane = host();

    expect(await lane.runAt(START, async () => done(124))).toEqual({
      ok: false,
      stderr: [
        `gh did not answer in 60 seconds, so cockpit-lane-post.yml may or may not be dispatched. The time of this try is recorded. Read the runs with \`gh run list --workflow cockpit-lane-post.yml\`. To post again, run the command after ${iso(START + 4 * MINUTE)}.\n`,
      ],
      maybeDispatched: true,
    });
    expect(lane.files.get(STAMP)).toBe(iso(START));
  });
});
