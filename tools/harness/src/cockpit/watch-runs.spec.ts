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
const OWN = "cockpit-lane-post undercurrent";
const run = (
  databaseId: number,
  status: string,
  conclusion = status === "completed" ? "success" : "",
  displayTitle = OWN,
): Run => ({
  displayTitle,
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
        "50",
        "--json",
        "databaseId,status,conclusion,url,displayTitle,createdAt",
      ],
      { timeoutMs: 60_000 },
    );
  });

  it.each([
    [1, `gh could not list the runs of ${FACTORY}: not signed in.`],
    [
      124,
      `gh did not answer in 60 seconds, so the runs of ${FACTORY} are not known.`,
    ],
  ])("says why, within 60 seconds, when gh exits %i", async (listCode, why) => {
    const reader = fake({ listFails: true, listCode });

    expect(await listingsOf(reader.input.runner, [FACTORY])).toBe(
      `${why} Run \`gh auth status\`. The post is tried again at its next turn.`,
    );
    expect(reader.runner.run).toHaveBeenCalledWith("gh", expect.any(Array), {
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
  const at = "in https://github.com/corekraft/kore/actions/runs/6";

  it.each([
    ["says nothing for a 202", "success", "202", undefined, []],
    [
      "stops for a 202 in a run that failed",
      "failure",
      "202",
      1,
      [
        `The ingest API answered 202 ${at}, but the run ended with conclusion failure. Read the failed steps with gh run view 6 --log-failed. After the fix, post once by hand with \`harness cockpit lane-publish --accept-run 6\`, then start the watch again. The watch stops.\n`,
      ],
    ],
    [
      "stops for another answer, and names the run",
      "success",
      "500",
      1,
      [
        `The ingest API answered with status 500 ${at}. The watch stops. Read the run log with gh run view 6 --log and fix the cause. Then post once by hand with \`harness cockpit lane-publish --accept-run 6\` and start the watch again: a start reads the newest run of each lane and of the factory, and stops while that run did not answer 202.\n`,
      ],
    ],
  ])("%s", async (_case, conclusion, status, result, said) => {
    const reader = fake({
      snapshots: [[run(6, "completed", conclusion)]],
      log: ACCEPTED(status),
    });

    expect(await answerOf(reader.input, LANE, 5)).toBe(result);
    expect(reader.stderr).toEqual(said);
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
      unread: `No new run of ${LANE} named \`${OWN}\` appeared in 10 minutes.`,
      command: LIST,
    });
    expect(reader.sleeps()).toBe(60);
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
    [
      "gives no log in 60 seconds",
      { code: 124, stdout: "", stderr: "" },
      `gh did not answer in 60 seconds, so the log of the run ${RUN_6} is not read. Run \`gh auth status\`.`,
      "--log",
    ],
  ])("says why when a finished run %s", async (_case, log, cause, flag) => {
    const reader = fake({ snapshots: [[run(6, "completed")]], log });

    expect(await answerOf(reader.input, LANE, 5)).toEqual({
      unread: cause,
      command: `gh run view 6 ${flag}`,
      retry:
        "post once by hand with `harness cockpit lane-publish --accept-run 6`",
    });
    expect(reader.runner.run).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining(["--log"]),
      { timeoutMs: 60_000 },
    );
  });
});

describe("a post job that GitHub skipped", () => {
  it("names the job condition and its fix, reads no log, and stops", async () => {
    const reader = fake({ snapshots: [[run(6, "completed", "skipped")]] });

    expect(await answerOf(reader.input, LANE, 5)).toBe(1);
    expect(reader.stderr).toEqual([
      `The run https://github.com/corekraft/kore/actions/runs/6 was skipped, so nothing was posted. The post job of ${LANE} runs only on main while the repository variable COCKPIT_PUBLISH is 'true'. Read it with \`gh variable get COCKPIT_PUBLISH --repo corekraft/kore\`. Ask owner-main; do not set it yourself. When the variable is 'true' again, post once by hand with \`harness cockpit lane-publish --accept-run 6\`, then start the watch again. The watch stops.\n`,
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

  it.each([
    [1, 0, `gh could not list the runs of ${LANE}: not signed in.`, 60],
    [
      124,
      60_000,
      `gh did not answer in 60 seconds, so the runs of ${LANE} are not known.`,
      9,
    ],
  ])(
    "says after 10 minutes why, when gh exits %i after %i ms",
    async (listCode, listMs, why, sleeps) => {
      const reader = fake({ listFails: true, listCode, listMs });

      expect(await answerOf(reader.input, LANE, 5)).toEqual({
        unread: `${why} Run \`gh auth status\`.`,
        command: LIST,
      });
      expect(reader.sleeps()).toBe(sleeps);
      expect(reader.stderr).toEqual([]);
    },
  );
});

describe("a later read of an answer that was not read", () => {
  it("lists once and does not wait", async () => {
    const reader = fake({ snapshots: [[run(6, "in_progress")]] });

    expect(await rereadOf(reader.input, LANE, 5)).toEqual({
      unread: `The run ${RUN_6} has not finished.`,
      command: "gh run view 6",
    });
    expect(reader.sleeps()).toBe(0);
    expect(reader.runner.run).toHaveBeenCalledOnce();
  });

  it("takes a new run when none was seen, and says when none is there", async () => {
    const found = fake({
      snapshots: [[run(6, "completed")]],
      log: ACCEPTED("202"),
    });
    const none = fake({ snapshots: [[run(5, "completed")]] });

    expect(await rereadOf(found.input, LANE, 5)).toBeUndefined();
    expect(await rereadOf(none.input, LANE, 5)).toEqual({
      unread: `No new run of ${LANE} named \`${OWN}\` is listed.`,
      command: LIST,
    });
  });

  it("says how to list the runs when gh cannot", async () => {
    const reader = fake({ listFails: true });

    expect(await rereadOf(reader.input, LANE, 5)).toEqual({
      unread: `gh could not list the runs of ${LANE}: not signed in. Run \`gh auth status\`.`,
      command: LIST,
    });
  });
});
