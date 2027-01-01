import { describe, expect, it, vi } from "vitest";
import {
  FACTORY_POST,
  LANE_POST,
  holdRefusal,
  lastPostOf,
  preDispatchRefusal,
  type PostRuleInput,
} from "./post-rules.js";
import type { Run } from "./watch-runs.js";

const NOW = new Date("2026-03-04T10:00:00.000Z");
const clock = {
  now: () => NOW,
  sleep: async () => undefined,
};

function input(
  exists: (path: string) => boolean,
  runMock = vi.fn(),
): PostRuleInput {
  return {
    runner: { run: runMock } as unknown as PostRuleInput["runner"],
    clock,
    fs: { exists: async (path: string) => exists(path) },
    env: { HOME: "/host" },
    lanesDir: "/lanes",
  };
}

function run(createdAt: string, databaseId = 9): Run {
  return {
    databaseId,
    status: "completed",
    conclusion: "success",
    url: `https://github.com/corekraft/kore/actions/runs/${databaseId}`,
    displayTitle: "cockpit-lane-post undercurrent",
    createdAt,
  };
}

describe("the hold file of a post", () => {
  it("stops a post when cockpit-post.hold is in the lanes folder, and says to remove it when the screen reads again", async () => {
    const outcome = await holdRefusal(
      input((path) => path === "/lanes/cockpit-post.hold"),
    );

    expect(outcome?.ok).toBe(false);
    expect(outcome?.ok === false && outcome.stderr.join("")).toContain(
      "/lanes/cockpit-post.hold",
    );
    expect(outcome?.ok === false && outcome.stderr.join("")).toContain(
      "Remove /lanes/cockpit-post.hold when the screen reads again",
    );
  });

  it("stops a post when merge.hold is in the lanes folder, and says not to delete it", async () => {
    const outcome = await holdRefusal(
      input((path) => path === "/lanes/merge.hold"),
    );

    expect(outcome?.ok).toBe(false);
    expect(outcome?.ok === false && outcome.stderr.join("")).toContain(
      "/lanes/merge.hold",
    );
    expect(outcome?.ok === false && outcome.stderr.join("")).toContain(
      "Wait until whoever set it removes it, and do not delete it",
    );
    expect(outcome?.ok === false && outcome.stderr.join("")).not.toContain(
      "Remove /lanes/merge.hold",
    );
  });

  it("lets a post continue when no hold file is in the lanes folder, after looking for both", async () => {
    expect(await holdRefusal(input(() => false))).toEqual({
      ok: true,
      looked: ["/lanes/cockpit-post.hold", "/lanes/merge.hold"],
    });
  });
});

describe("the newest time of a post", () => {
  it("reads the run with the newest createdAt and ignores runs without one", () => {
    const old = run("2026-03-04T09:50:00.000Z", 1);
    const newest = run("2026-03-04T09:58:00.000Z", 2);
    const noTime = { ...run("", 3) };
    delete noTime.createdAt;

    expect(lastPostOf([noTime, old, newest])).toEqual({
      at: Date.parse(newest.createdAt!),
      run: newest,
    });
  });
});

describe("the checks before a post", () => {
  it("refuses while a run of the workflow is not completed", async () => {
    const busy = { ...run("2026-03-04T09:00:00.000Z"), status: "in_progress" };
    const outcome = await preDispatchRefusal(
      input(() => false),
      [busy],
      LANE_POST,
      NOW,
    );

    expect(outcome?.ok).toBe(false);
    expect(outcome?.ok === false && outcome.stderr.join("")).toContain(
      "in progress",
    );
  });

  it("refuses while the newest run is under 4 minutes old on any host", async () => {
    const outcome = await preDispatchRefusal(
      input(() => false),
      [run("2026-03-04T09:58:00.000Z")],
      LANE_POST,
      NOW,
    );

    expect(outcome?.ok).toBe(false);
    expect(outcome?.ok === false && outcome.stderr.join("")).toContain(
      "at most once in 4 minutes",
    );
  });

  it("refuses when the newest earlier run answered other than 202", async () => {
    const view = vi.fn(async () => ({
      code: 0,
      stdout: "The ingest API answered with status 500.",
      stderr: "",
    }));
    const outcome = await preDispatchRefusal(
      input(() => false, view),
      [run("2026-03-04T09:50:00.000Z")],
      FACTORY_POST,
      NOW,
    );

    expect(outcome?.ok).toBe(false);
    expect(outcome?.ok === false && outcome.stderr.join("")).toContain(
      "status 500",
    );
    expect(outcome?.ok === false && outcome.stderr.join("")).toContain(
      "--accept-run 9",
    );
  });
});
