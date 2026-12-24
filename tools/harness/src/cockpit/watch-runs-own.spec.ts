import { describe, expect, it } from "vitest";
import {
  answerOf,
  listingsOf,
  liveRunsOf,
  rereadOf,
  unreadRunsOf,
  type Run,
} from "./watch-runs.js";

const FACTORY = "cockpit-factory-post.yml";
const LANE = "cockpit-lane-post.yml";
const run = (
  databaseId: number,
  conclusion = "success",
  name = "undercurrent",
): Run => ({
  displayTitle: `cockpit-lane-post ${name}`,
  databaseId,
  status: "completed",
  conclusion,
  url: `https://github.com/corekraft/kore/actions/runs/${databaseId}`,
});

function fake(snapshots: Run[][], answers: Record<string, string>) {
  let listed = 0;
  let sleeps = 0;
  const stderr: string[] = [];
  const input = {
    runner: {
      run: async (_command: string, args: readonly string[]) => {
        if (args[1] === "view") {
          const stdout = `The ingest API answered with status ${answers[args[2]!]}.\n`;
          return { code: 0, stdout, stderr: "" };
        }
        const next = snapshots[Math.min(listed, snapshots.length - 1)];
        listed += 1;
        return { code: 0, stdout: JSON.stringify(next), stderr: "" };
      },
    },
    clock: {
      now: () => new Date(sleeps * 10_000),
      sleep: async () => void (sleeps += 1),
    },
    stderr: (text: string) => void stderr.push(text),
  };
  return { input, stderr, sleeps: () => sleeps };
}

const other = run(7, "success", "lanes");
const done = run(6);
const failed = run(6, "failure");

describe("whose run the watch reads", () => {
  it.each([
    ["its own 500 below a 202 of another lane", LANE, [[other, failed]], 1],
    [
      "its own run, not the one of another lane listed before it",
      LANE,
      [[other], [other, done]],
      undefined,
    ],
    [
      "each newer run of the factory, whatever its name",
      FACTORY,
      [[run(7, "success", "any"), failed]],
      1,
    ],
  ])("is %s", async (_case, workflow, snapshots, result) => {
    const six = result === undefined ? "202" : "500";
    const reader = fake(snapshots, { "7": "202", "6": six });

    expect(await answerOf(reader.input, workflow, 5)).toBe(result);
    expect(reader.sleeps()).toBe(snapshots.length);
  });

  it("is each newer run of its lane at a later read, and any stops it", async () => {
    const reader = fake([[run(8), done]], { "8": "202", "6": "500" });

    expect(await rereadOf(reader.input, LANE, 5)).toBe(1);
    expect(reader.stderr.join("")).toContain(`status 500 in ${done.url}.`);
    expect(reader.sleeps()).toBe(0);
  });
});

describe("a run that is not finished", () => {
  it.each(["queued", "in_progress", "pending", "waiting", "requested"])(
    "is live while GitHub calls it %s",
    (status) => {
      const listed = { [LANE]: [{ ...done, status }, run(5)] };

      expect(liveRunsOf(listed).map((each) => each.status)).toEqual([status]);
    },
  );
});

describe("a list of runs that is not JSON", () => {
  it("names the command that shows what gh prints", async () => {
    const runner = {
      run: async () => ({ code: 0, stdout: "<html>", stderr: "" }),
    };

    expect(await listingsOf(runner, [LANE])).toBe(
      `gh printed no JSON for the runs of ${LANE}. Run \`gh run list --workflow ${LANE} --json status\` to see what it prints. The post is tried again at its next turn.`,
    );
  });
});

describe("the runs that the watch has not read", () => {
  const runs = [run(9, "success", "lanes"), run(8), run(7, "success", "lanes")];
  const ids = (after: number | undefined) =>
    unreadRunsOf(runs, after).map((each) => each.databaseId);

  it("are the newest of each lane at a start", () => {
    expect(ids(undefined)).toEqual([9, 8]);
  });

  it("are every newer run of each lane after a read", () => {
    expect(ids(6)).toEqual([9, 8, 7]);
  });
});
