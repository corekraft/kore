import { describe, expect, it, vi } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-post.js";
import { checkedLaneRecordOf } from "./lane-publish.js";

vi.mock("./lane-publish.js", () => ({ checkedLaneRecordOf: vi.fn() }));

const NOW = "2026-03-04T10:00:00.000Z";
const STAMP = "/main/.kore/cockpit/lane-posted-at";
const RECORD = { name: "undercurrent" };

function posting(fake: { dryRun?: boolean; last?: string; gh?: string } = {}) {
  vi.mocked(checkedLaneRecordOf).mockResolvedValue({
    ok: true,
    record: RECORD as never,
  });
  const files = new Map(fake.last === undefined ? [] : [[STAMP, fake.last]]);
  const run = vi.fn(async () => ({
    code: fake.gh === undefined ? 0 : 1,
    stdout: "",
    stderr: fake.gh ?? "",
  }));
  const sleep = vi.fn(async () => undefined);
  const input = {
    fs: {
      exists: async (path: string) => files.has(path),
      readFile: async (path: string) => files.get(path)!,
      writeFile: async (path: string, text: string) =>
        void files.set(path, text),
    },
    runner: { run },
    clock: { now: () => new Date(NOW), sleep },
    stateRoot: "/main",
    dryRun: fake.dryRun ?? false,
  } as unknown as LanePublishInput;
  return { publish: () => lanePublishOf(input), run, sleep, files };
}

describe("posting the lane record", () => {
  it("prints the record on a dry run and runs nothing", async () => {
    const lane = posting({ dryRun: true });

    expect(await lane.publish()).toEqual({
      ok: true,
      stdout: `${JSON.stringify(RECORD, null, 2)}\n`,
    });
    expect(lane.run).not.toHaveBeenCalled();
  });

  it("posts nothing when the record is refused", async () => {
    const lane = posting();
    vi.mocked(checkedLaneRecordOf).mockResolvedValue({
      ok: false,
      stderr: ["$.now\n"],
    });

    expect(await lane.publish()).toEqual({ ok: false, stderr: ["$.now\n"] });
    expect(lane.run).not.toHaveBeenCalled();
  });

  it("dispatches the record once to cockpit-lane-post.yml on main, after 2 seconds", async () => {
    const lane = posting();

    expect((await lane.publish()).ok).toBe(true);
    expect(lane.run.mock.calls).toEqual([
      [
        "gh",
        [
          "workflow",
          "run",
          "cockpit-lane-post.yml",
          "--repo",
          "corekraft/kore",
          "--ref",
          "main",
          "-f",
          `record=${JSON.stringify(RECORD)}`,
        ],
      ],
    ]);
    expect(lane.sleep).toHaveBeenCalledWith(2000);
    expect(lane.files.get(STAMP)).toBe(NOW);
  });

  it("refuses a second post within 10 minutes", async () => {
    const lane = posting({ last: "2026-03-04T09:51:00.000Z" });

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [
        "The last lane post was at 2026-03-04T09:51:00.000Z. A lane posts at most once in 10 minutes. Run the command again after 2026-03-04T10:01:00.000Z.\n",
      ],
    });
    expect(lane.run).not.toHaveBeenCalled();
  });

  it("says why gh did not dispatch, and keeps no time of a post", async () => {
    const lane = posting({ gh: "not signed in\n" });

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [
        "gh did not dispatch cockpit-lane-post.yml: not signed in. Run `gh auth status`, then run the command again.\n",
      ],
    });
    expect(lane.files.has(STAMP)).toBe(false);
  });
});
