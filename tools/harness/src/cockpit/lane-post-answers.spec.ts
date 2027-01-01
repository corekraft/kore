import { describe, expect, it, vi } from "vitest";
import { NOW, RECORD, STAMP, posting } from "./lane-post-test-support.js";

vi.mock("./lane-publish.js", () => ({ checkedLaneRecordOf: vi.fn() }));

function earlierRun(
  createdAt: string,
  databaseId = 9,
  displayTitle = "cockpit-lane-post undercurrent",
) {
  return {
    databaseId,
    status: "completed",
    conclusion: "success",
    url: `https://github.com/corekraft/kore/actions/runs/${databaseId}`,
    displayTitle,
    createdAt,
  };
}

describe("the answers around a lane post", () => {
  it("dispatches nothing when an earlier run answered other than 202", async () => {
    const lane = posting({
      runs: [earlierRun("2026-03-04T09:50:00.000Z")],
      runAnswer: "500",
    });
    const outcome = await lane.publish();

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain(
      "The ingest API answered with status 500 in https://github.com/corekraft/kore/actions/runs/9. The post stops.",
    );
    expect(lane.dispatches()).toEqual([]);
    expect(lane.files.has(STAMP)).toBe(false);
  });

  it("stops before the dispatch when an earlier answer is not read", async () => {
    const lane = posting({
      runs: [earlierRun("2026-03-04T09:50:00.000Z")],
      viewLog: "",
    });
    const outcome = await lane.publish();

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain(
      "has no ingest answer",
    );
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain(
      "--accept-run 9",
    );
    expect(lane.dispatches()).toEqual([]);
  });

  it("dispatches once after the operator reads the failed run and fixes the cause", async () => {
    const stopped = posting({
      runs: [earlierRun("2026-03-04T09:50:00.000Z")],
      runAnswer: "500",
      dispatchedAnswer: "202",
    });

    expect((await stopped.publish()).ok).toBe(false);
    expect(stopped.dispatches()).toEqual([]);

    const fixed = posting({
      runs: [earlierRun("2026-03-04T09:50:00.000Z")],
      runAnswer: "500",
      dispatchedAnswer: "202",
      acceptRun: [9],
    });
    const outcome = await fixed.publish();

    expect(outcome.ok).toBe(true);
    expect(fixed.dispatches()).toHaveLength(1);
  });

  it("still stops when --accept-run names another run", async () => {
    const lane = posting({
      runs: [earlierRun("2026-03-04T09:50:00.000Z")],
      runAnswer: "500",
      acceptRun: [10],
    });
    const outcome = await lane.publish();

    expect(outcome.ok).toBe(false);
    expect(lane.dispatches()).toEqual([]);
  });

  it("stops after the dispatch when its run answers other than 202", async () => {
    const lane = posting({ runAnswer: "500" });
    const outcome = await lane.publish();

    expect(outcome).toMatchObject({ ok: false, maybeDispatched: true });
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain("status 500");
    expect(lane.dispatches()).toHaveLength(1);
  });
});

describe("accepting several failed lane runs", () => {
  const twoFailedLanes = [
    earlierRun("2026-03-04T09:50:00.000Z", 9, "cockpit-lane-post other"),
    earlierRun("2026-03-04T09:51:00.000Z", 10),
  ];

  it("refuses when one of two failed lanes is accepted, and names both run ids", async () => {
    const lane = posting({
      runs: twoFailedLanes,
      runAnswer: "500",
      acceptRun: [9],
    });
    const outcome = await lane.publish();

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain(
      "--accept-run 9,10",
    );
    expect(lane.dispatches()).toEqual([]);
  });

  it("dispatches once when both failed lanes are accepted", async () => {
    const lane = posting({
      runs: twoFailedLanes,
      runAnswer: "500",
      dispatchedAnswer: "202",
      acceptRun: [9, 10],
    });
    const outcome = await lane.publish();

    expect(outcome.ok).toBe(true);
    expect(lane.dispatches()).toHaveLength(1);
  });

  it("names the new run and the accepted runs that are still newest of their lane after a dispatch", async () => {
    const lane = posting({
      runs: twoFailedLanes,
      runAnswer: "500",
      dispatchedAnswer: "500",
      acceptRun: [9, 10],
    });
    const outcome = await lane.publish();

    expect(outcome).toMatchObject({ ok: false, maybeDispatched: true });
    const said = outcome.ok ? "" : outcome.stderr.join("");
    expect(said).toContain("--accept-run 9,101");
    expect(said).not.toContain("--accept-run 9,10,101");
  });
});

describe("a hold file of the lanes folder", () => {
  it("stops a post before the dispatch when it exists at the start", async () => {
    const hold = "/host/lanes/cockpit-post.hold";
    const lane = posting({ holds: [hold] });
    const outcome = await lane.publish();

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain(hold);
    expect(lane.dispatches()).toEqual([]);
  });

  it("stops a post before the dispatch when the file appears during the post", async () => {
    const hold = "/host/lanes/cockpit-post.hold";
    const lane = posting({
      onList: (files) => void files.set(hold, ""),
    });
    const outcome = await lane.publish();

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain(hold);
    expect(lane.dispatches()).toEqual([]);
  });

  it.each([
    ["unset", {}],
    ["empty", { HOME: "" }],
  ])(
    "dispatches nothing when HOME is %s and no lanes folder is named",
    async (_case, env) => {
      const lane = posting({ env });
      const outcome = await lane.publish();

      expect(outcome).toEqual({
        ok: false,
        stderr: [
          "Nothing is dispatched: HOME is not set, so the hold files cannot be checked. Set HOME to the home folder of the agent user, then run the command again.\n",
        ],
      });
      expect(lane.dispatches()).toEqual([]);
    },
  );
});

describe("the least gap of 4 minutes across hosts", () => {
  it("dispatches nothing when another host posted under 4 minutes ago", async () => {
    const lane = posting({ runs: [earlierRun("2026-03-04T09:58:00.000Z")] });

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [
        "The last lane post was at 2026-03-04T09:58:00.000Z. A lane posts at most once in 4 minutes. Run the command again after 2026-03-04T10:02:00.000Z. See https://github.com/corekraft/kore/actions/runs/9.\n",
      ],
    });
    expect(lane.dispatches()).toEqual([]);
  });

  it("posts when the newest run of another host is 4 minutes old", async () => {
    const lane = posting({ runs: [earlierRun("2026-03-04T09:56:00.000Z")] });

    expect((await lane.publish()).ok).toBe(true);
    expect(lane.dispatches()).toHaveLength(1);
  });

  it("records no time for a refused post and never dispatches", async () => {
    const lane = posting({ runs: [earlierRun(NOW)] });

    expect(await lane.publish()).toMatchObject({ ok: false });
    expect(lane.files.get(STAMP)).toBeUndefined();
    expect(lane.dispatches()).toEqual([]);
  });
});

describe("the lane record of a post", () => {
  it("keeps the record when it fits", async () => {
    const lane = posting({ record: RECORD });

    expect((await lane.publish()).ok).toBe(true);
    expect(lane.dispatches()).toHaveLength(1);
    expect(lane.dispatches()[0]?.[1]).toContain(
      `record=${JSON.stringify(RECORD)}`,
    );
  });
});
