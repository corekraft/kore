import { describe, expect, it, vi } from "vitest";
import type { Outcome } from "./publish.js";
import { watchOf, type WatchInput } from "./watch.js";

const FACTORY = "cockpit-factory-post.yml";
const LANE = "cockpit-lane-post.yml";
const URL_100 = "https://github.com/corekraft/kore/actions/runs/100";

interface Posted {
  workflow: string;
  databaseId: number;
  status: string;
  answer: string | null;
  lane: string;
}

function ghOf(runs: Posted[]) {
  return async (_command: string, args: readonly string[]) => {
    if (args[1] === "view") {
      const found = runs.find((run) => String(run.databaseId) === args[2])!;
      const stdout =
        found.answer === null
          ? ""
          : `The ingest API answered with status ${found.answer}.\n`;
      return { code: 0, stdout, stderr: "" };
    }
    const workflow = args[args.indexOf("--workflow") + 1];
    const listed = runs
      .filter((run) => run.workflow === workflow)
      .map((run) => ({
        databaseId: run.databaseId,
        status: run.status,
        conclusion: run.answer === "202" ? "success" : "failure",
        url: `https://github.com/corekraft/kore/actions/runs/${run.databaseId}`,
        displayTitle:
          run.lane === ""
            ? "cockpit-lane-post"
            : `cockpit-lane-post ${run.lane}`,
      }));
    return { code: 0, stdout: JSON.stringify(listed), stderr: "" };
  };
}

function host() {
  const runs: Posted[] = [];
  const stderr: string[] = [];
  let sleeps = 0;
  let holdAt = 0;
  let now = 0;
  const add = (
    workflow: string,
    answer: string | null,
    status = "completed",
    lane = "undercurrent",
  ) => {
    const databaseId = 100 + runs.length;
    runs.unshift({ workflow, databaseId, status, answer, lane });
  };
  const publishing = (workflow: string) =>
    vi.fn(async (): Promise<Outcome> => {
      add(workflow, "202");
      return { ok: true, stdout: "" };
    });
  const publish = { factory: publishing(FACTORY), lane: publishing(LANE) };
  const input: WatchInput = {
    pid: 1,
    lanesDir: "/lanes",
    fs: { exists: async () => sleeps >= holdAt },
    runner: { run: ghOf(runs) },
    clock: {
      now: () => new Date(now),
      sleep: async (ms) => {
        sleeps += 1;
        now += ms;
        for (const run of runs) {
          run.status = "completed";
        }
      },
    },
    publish,
    stdout: () => {},
    stderr: (text) => void stderr.push(text),
  };
  const watch = (stopAfterSleeps = 4) => {
    holdAt = sleeps + stopAfterSleeps;
    return watchOf(input);
  };
  const posts = () =>
    publish.factory.mock.calls.length + publish.lane.mock.calls.length;
  return { add, runs, publish, stderr, watch, posts, now: () => now };
}

describe("a watch that starts and finds runs of an earlier one", () => {
  it.each([
    ["the lane run answered 500", LANE, "500", "completed"],
    ["the factory run answered 500", FACTORY, "500", "completed"],
    ["a run still in progress then answers 500", LANE, "500", "in_progress"],
    ["a run still pending then answers 500", FACTORY, "500", "pending"],
    ["a run gives no answer in 3 reads", FACTORY, null, "completed"],
  ])("posts nothing when %s", async (_case, workflow, answer, status) => {
    const world = host();
    world.add(workflow, answer, status);

    expect(await world.watch(100)).toBe(1);
    expect(world.posts()).toBe(0);
    expect(world.stderr.at(-1)).toContain("harness cockpit ");
  });

  it.each([
    ["its own run answered 202", "202", "undercurrent"],
    ["an older 500 of a lane has a newer 202 of that lane", "500", "lanes"],
    ["a 500 from before runs had lane names has a newer run", "500", ""],
  ])("posts when %s", async (_case, older, lane) => {
    const world = host();
    world.add(LANE, older, "completed", lane);
    world.add(LANE, "202", "completed", lane === "" ? "undercurrent" : lane);

    expect(await world.watch()).toBe(0);
    expect(world.posts()).toBeGreaterThan(0);
  });

  it("reads after a hold the answer it did not read before it", async () => {
    const world = host();
    world.publish.factory.mockImplementationOnce(async () => {
      world.add(FACTORY, null);
      return { ok: true, stdout: "" };
    });

    expect(await world.watch(1)).toBe(0);
    world.runs[0]!.answer = "500";

    expect(await world.watch(100)).toBe(1);
    expect(world.posts()).toBe(1);
    expect(world.stderr.at(-1)).toContain(`status 500 in ${URL_100}.`);
  });

  it("stops at each start until a newer post by hand answers 202", async () => {
    const world = host();
    world.add(LANE, "500");

    expect(await world.watch()).toBe(1);
    expect(await world.watch()).toBe(1);
    world.add(LANE, "202");

    expect(await world.watch()).toBe(0);
    expect(world.posts()).toBeGreaterThan(0);
  });
});

describe("a run that the watch did not dispatch itself", () => {
  it("is read before the next post, after a dispatch that gh said it did not make", async () => {
    const world = host();
    world.publish.factory.mockImplementationOnce(async () => {
      world.add(FACTORY, "500");
      return { ok: false, stderr: ["gh did not dispatch\n"] };
    });

    expect(await world.watch(100)).toBe(1);
    expect(world.publish.lane).not.toHaveBeenCalled();
  });
});

describe("an answer of a post of any lane", () => {
  it.each([
    ["another lane answered 500 above its own 202", "202", "500"],
    ["another lane answered 202 above its own 500", "500", "202"],
  ])("stops the watch when %s", async (_case, own, other) => {
    const world = host();
    world.add(LANE, own);
    world.add(LANE, other, "completed", "lanes");

    expect(await world.watch()).toBe(1);
    expect(world.posts()).toBe(0);
  });

  it("names the other lane, which has to post again", async () => {
    const world = host();
    world.add(LANE, "500", "completed", "lanes");

    expect(await world.watch()).toBe(1);
    expect(world.stderr.at(-1)).toContain(
      "Then have the lane `lanes` post again and start the watch again",
    );
  });

  it("holds for 3 reads, 4 minutes apart, on a run with no answer", async () => {
    const world = host();
    world.add(LANE, null, "completed", "lanes");

    expect(await world.watch(100)).toBe(1);
    expect(world.posts()).toBe(0);
    expect(world.now()).toBeGreaterThanOrEqual(2 * 240_000);
    expect(world.stderr).toHaveLength(3);
    expect(world.stderr.at(-1)).toContain("have the lane `lanes` post again");
  });

  it("is read while the watch runs, though a newer 202 of that lane follows", async () => {
    const world = host();
    world.publish.factory.mockImplementationOnce(async () => {
      world.add(FACTORY, "202");
      world.add(LANE, "500", "completed", "lanes");
      world.add(LANE, "202", "completed", "lanes");
      return { ok: true, stdout: "" };
    });

    expect(await world.watch(100)).toBe(1);
    expect(world.publish.lane).not.toHaveBeenCalled();
  });
});

describe("a post that succeeds with a cause to tell", () => {
  it("prints each cause, so that an unknown state of main is not silent", async () => {
    const world = host();
    const causes = ["main is unknown: invented cause. Run it again.\n"];
    world.publish.factory.mockImplementationOnce(async () => {
      world.add(FACTORY, "202");
      return { ok: true, stdout: "", stderr: causes };
    });

    expect(await world.watch()).toBe(0);
    expect(world.stderr).toEqual(causes);
  });
});
