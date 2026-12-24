import { describe, expect, it, vi } from "vitest";
import {
  answerOf,
  listingsOf,
  liveRunsOf,
  rereadOf,
  type Run,
} from "./watch-runs.js";

const FACTORY = "cockpit-factory-post.yml";
const LANE = "cockpit-lane-post.yml";
const run = (
  databaseId: number,
  status: string,
  conclusion = status === "completed" ? "success" : "",
): Run => ({
  databaseId,
  status,
  conclusion,
  url: `https://github.com/corekraft/kore/actions/runs/${databaseId}`,
});

function fake(options: {
  snapshots?: Run[][];
  listFails?: boolean;
  failedLists?: number;
  listCode?: number;
  listMs?: number;
  log?: { code: number; stdout: string; stderr: string };
}) {
  const snapshots = options.snapshots ?? [[]];
  let listed = 0;
  let asked = 0;
  let now = 0;
  const runner = {
    run: vi.fn(async (_command: string, args: readonly string[]) => {
      if (args[1] === "view") {
        return options.log ?? { code: 0, stdout: "", stderr: "" };
      }
      asked += 1;
      now += options.listMs ?? 0;
      if (options.listFails === true || asked <= (options.failedLists ?? 0)) {
        const code = options.listCode ?? 1;
        return { code, stdout: "", stderr: "not signed in" };
      }
      const next = snapshots[Math.min(listed, snapshots.length - 1)]!;
      listed += 1;
      return { code: 0, stdout: JSON.stringify(next), stderr: "" };
    }),
  };
  const stderr: string[] = [];
  let sleeps = 0;
  const input = {
    runner,
    clock: {
      now: () => new Date(now),
      sleep: async (ms: number) => {
        sleeps += 1;
        now += ms;
      },
    },
    stderr: (text: string) => void stderr.push(text),
  };
  return { input, runner, stderr, sleeps: () => sleeps };
}

const ACCEPTED = (answer: string) => ({
  code: 0,
  stdout: [
    'echo "The ingest API answered with status $status."',
    `The ingest API answered with status ${answer}.`,
    "",
  ].join("\n"),
  stderr: "",
});

describe("reading the post runs", () => {
  it("lists the runs of each post workflow", async () => {
    const reader = fake({ snapshots: [[run(7, "completed")]] });

    expect(await listingsOf(reader.input.runner, [FACTORY, LANE])).toEqual({
      [FACTORY]: [run(7, "completed")],
      [LANE]: [run(7, "completed")],
    });
    expect(reader.runner.run).toHaveBeenCalledWith(
      "gh",
      [
        "run",
        "list",
        "--repo",
        "corekraft/kore",
        "--workflow",
        FACTORY,
        "--limit",
        "5",
        "--json",
        "databaseId,status,conclusion,url",
      ],
      { timeoutMs: 60_000 },
    );
  });

  it("says why the runs are not known when gh cannot list them", async () => {
    const reader = fake({ listFails: true });

    expect(await listingsOf(reader.input.runner, [FACTORY])).toBe(
      `gh could not list the runs of ${FACTORY}: not signed in. Run \`gh auth status\`. The post is tried again at its next turn.`,
    );
  });

  it("names a call to gh that did not answer in 60 seconds, and limits each call to 60 seconds", async () => {
    const runner = {
      run: vi.fn(async () => ({ code: 124, stdout: "", stderr: "" })),
    };

    expect(await listingsOf(runner, [FACTORY])).toBe(
      `gh did not answer in 60 seconds, so the runs of ${FACTORY} are not known. Run \`gh auth status\`. The post is tried again at its next turn.`,
    );
    expect(runner.run).toHaveBeenCalledWith("gh", expect.any(Array), {
      timeoutMs: 60_000,
    });
  });

  it("finds the queued and in-progress runs of every listed workflow", () => {
    expect(
      liveRunsOf({
        [FACTORY]: [run(1, "completed")],
        [LANE]: [run(2, "queued"), run(3, "in_progress")],
      }).map((each) => each.databaseId),
    ).toEqual([2, 3]);
  });
});

describe("the ingest answer of a finished run", () => {
  it("gives no answer to stop on for a run that says 202", async () => {
    const reader = fake({
      snapshots: [[run(6, "completed")]],
      log: ACCEPTED("202"),
    });

    expect(await answerOf(reader.input, LANE, 5)).toBeUndefined();
    expect(reader.stderr).toEqual([]);
  });

  it("prints a run that logs 202 but ends with a failure, and stops", async () => {
    const reader = fake({
      snapshots: [[run(6, "completed", "failure")]],
      log: ACCEPTED("202"),
    });

    expect(await answerOf(reader.input, LANE, 5)).toBe(1);
    expect(reader.stderr.join("")).toContain(
      "The ingest API answered 202 in https://github.com/corekraft/kore/actions/runs/6, but the run ended with conclusion failure. Read the failed steps with gh run view 6 --log-failed. The watch stops.",
    );
  });

  it("prints the run URL and returns 1 for an answer other than 202", async () => {
    const reader = fake({
      snapshots: [[run(6, "completed")]],
      log: ACCEPTED("500"),
    });

    expect(await answerOf(reader.input, LANE, 5)).toBe(1);
    expect(reader.stderr.join("")).toContain(
      "The ingest API answered with status 500 in https://github.com/corekraft/kore/actions/runs/6.",
    );
  });

  it("waits for the new run, not for the run that was newest before the dispatch", async () => {
    const reader = fake({
      snapshots: [
        [run(5, "completed")],
        [run(6, "in_progress"), run(5, "completed")],
        [run(6, "completed"), run(5, "completed")],
      ],
      log: ACCEPTED("202"),
    });

    expect(await answerOf(reader.input, LANE, 5)).toBeUndefined();
    expect(reader.sleeps()).toBe(3);
  });

  it("gives up on a run that does not finish in 10 minutes, and names it", async () => {
    const reader = fake({ snapshots: [[run(6, "in_progress")]] });

    expect(await answerOf(reader.input, LANE, 5)).toEqual({
      unread: `The ${LANE} run did not finish in 10 minutes.`,
      command: "gh run view 6",
      id: 6,
    });
    expect(reader.sleeps()).toBe(60);
  });
});

const RUN_6 = "https://github.com/corekraft/kore/actions/runs/6";
const LIST = `gh run list --workflow ${LANE}`;

describe("a run that cannot be read cleanly", () => {
  it("says that no new run appeared in 10 minutes, and does not say it did not finish", async () => {
    const reader = fake({ snapshots: [[run(5, "completed")]] });

    expect(await answerOf(reader.input, LANE, 5)).toEqual({
      unread: `No new run of ${LANE} appeared in 10 minutes.`,
      command: LIST,
    });
    expect(reader.sleeps()).toBe(60);
  });

  it("says that a call to read the log did not answer, and how to read it", async () => {
    const reader = fake({
      snapshots: [[run(6, "completed")]],
      log: { code: 124, stdout: "", stderr: "" },
    });

    expect(await answerOf(reader.input, LANE, 5)).toEqual({
      unread: `gh did not answer in 60 seconds, so the log of the run ${RUN_6} is not read. Run \`gh auth status\`.`,
      command: "gh run view 6 --log",
      id: 6,
    });
    expect(reader.runner.run).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining(["--log"]),
      { timeoutMs: 60_000 },
    );
  });

  it.each([
    [
      "has no answer line",
      { code: 0, stdout: "Set up job\n", stderr: "" },
      `The run ${RUN_6} has no ingest answer; its conclusion is success.`,
      "--log-failed",
    ],
    [
      "cannot give its log",
      { code: 1, stdout: "", stderr: "not signed in" },
      `gh could not read the log of the run ${RUN_6}: not signed in. Run \`gh auth status\`.`,
      "--log",
    ],
  ])("says why when a finished run %s", async (_case, log, cause, flag) => {
    const reader = fake({ snapshots: [[run(6, "completed")]], log });

    expect(await answerOf(reader.input, LANE, 5)).toEqual({
      unread: cause,
      command: `gh run view 6 ${flag}`,
      id: 6,
    });
  });
});

describe("a post job that GitHub skipped", () => {
  it("names the job condition and its fix, reads no log, and stops", async () => {
    const reader = fake({ snapshots: [[run(6, "completed", "skipped")]] });

    expect(await answerOf(reader.input, LANE, 5)).toBe(1);
    expect(reader.stderr).toEqual([
      `The run https://github.com/corekraft/kore/actions/runs/6 was skipped, so nothing was posted. The post job of ${LANE} runs only on main while the repository variable COCKPIT_PUBLISH is 'true'. Read it with \`gh variable get COCKPIT_PUBLISH --repo corekraft/kore\`. When posts must run, set it to true, then start the watch again. The watch stops.\n`,
    ]);
    expect(reader.runner.run).toHaveBeenCalledTimes(1);
  });
});

describe("a list of the runs that fails while the watch waits", () => {
  it("is asked again, so a later answer other than 202 still stops", async () => {
    const reader = fake({
      failedLists: 2,
      snapshots: [[run(6, "completed")]],
      log: ACCEPTED("500"),
    });

    expect(await answerOf(reader.input, LANE, 5)).toBe(1);
    expect(reader.stderr.join("")).toContain("status 500");
  });

  it("says after 10 minutes why the runs are not known", async () => {
    const reader = fake({ listFails: true });

    expect(await answerOf(reader.input, LANE, 5)).toEqual({
      unread: `gh could not list the runs of ${LANE}: not signed in. Run \`gh auth status\`.`,
      command: LIST,
    });
    expect(reader.sleeps()).toBe(60);
    expect(reader.stderr).toEqual([]);
  });

  it("keeps to 10 minutes when each call hangs", async () => {
    const reader = fake({ listFails: true, listCode: 124, listMs: 60_000 });

    expect(await answerOf(reader.input, LANE, 5)).toEqual({
      unread: `gh did not answer in 60 seconds, so the runs of ${LANE} are not known. Run \`gh auth status\`.`,
      command: LIST,
    });
    expect(reader.sleeps()).toBe(9);
  });
});

describe("a later read of an answer that was not read", () => {
  it("lists once, does not wait, and keeps the run it looks for", async () => {
    const reader = fake({ snapshots: [[run(6, "in_progress")]] });

    expect(await rereadOf(reader.input, LANE, 5, 6)).toEqual({
      unread: `The run ${RUN_6} has not finished.`,
      command: "gh run view 6",
      id: 6,
    });
    expect(reader.sleeps()).toBe(0);
    expect(reader.runner.run).toHaveBeenCalledOnce();
  });

  it("reads the run it already knows, though a newer one is listed", async () => {
    const reader = fake({
      snapshots: [[run(8, "completed"), run(6, "completed")]],
      log: ACCEPTED("500"),
    });

    expect(await rereadOf(reader.input, LANE, 5, 6)).toBe(1);
    expect(reader.stderr.join("")).toContain(`status 500 in ${RUN_6}.`);
  });

  it("takes a new run when none was seen, and says when none is there", async () => {
    const found = fake({
      snapshots: [[run(6, "completed")]],
      log: ACCEPTED("202"),
    });
    const none = fake({ snapshots: [[run(5, "completed")]] });

    expect(await rereadOf(found.input, LANE, 5, undefined)).toBeUndefined();
    expect(await rereadOf(none.input, LANE, 5, undefined)).toEqual({
      unread: `No new run of ${LANE} is listed.`,
      command: LIST,
    });
  });

  it("keeps the run it looks for when gh cannot list", async () => {
    const reader = fake({ listFails: true });

    expect(await rereadOf(reader.input, LANE, 5, 6)).toEqual({
      unread: `gh could not list the runs of ${LANE}: not signed in. Run \`gh auth status\`.`,
      command: "gh run view 6 --log",
      id: 6,
    });
  });
});
