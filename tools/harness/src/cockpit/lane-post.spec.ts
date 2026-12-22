import { describe, expect, it, vi } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-post.js";
import { checkedLaneRecordOf } from "./lane-publish.js";

vi.mock("./lane-publish.js", () => ({ checkedLaneRecordOf: vi.fn() }));

const NOW = "2026-03-04T10:00:00.000Z";
const STAMP = "/main/.kore/cockpit/lane-posted-at";
const RECORD = { name: "undercurrent" };
const FLAGS = "/repo/infra/environments/nonprod/flags/undercurrent.json";
const flags = (value: unknown) =>
  JSON.stringify({ flags: { "undercurrent.cockpit-lane-publish": value } });

interface Fake {
  dryRun?: boolean;
  last?: string;
  gh?: string;
  flagFile?: string | null;
}

function posting(fake: Fake = {}) {
  vi.mocked(checkedLaneRecordOf).mockResolvedValue({
    ok: true,
    record: RECORD as never,
  });
  const { flagFile = flags(true) } = fake;
  const files = new Map(fake.last === undefined ? [] : [[STAMP, fake.last]]);
  if (flagFile !== null) {
    files.set(FLAGS, flagFile);
  }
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
    root: "/repo",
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
});

describe("the flag that gates the lane post", () => {
  it.each([
    ["the flag is off", flags(false)],
    ["the flag is the word true", flags("true")],
    ["the file holds null", "null"],
    ["the file is missing", null],
    ["the file is not JSON", "{"],
  ])("dispatches nothing when %s", async (_case, flagFile) => {
    const lane = posting({ flagFile });

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [
        `Nothing is dispatched: ${FLAGS} does not set undercurrent.cockpit-lane-publish to true, or the file is missing or is not JSON. To turn the post on, first record a proof of the post. Then merge one change that sets the flag to true in that file and adds its entry, with that proof, to infra/activations.yaml. A dry run prints the record while the flag is off.\n`,
      ],
    });
    expect(lane.run).not.toHaveBeenCalled();
    expect(lane.files.has(STAMP)).toBe(false);
  });

  it("prints the record on a dry run while the flag is off", async () => {
    const lane = posting({ dryRun: true, flagFile: flags(false) });

    expect((await lane.publish()).ok).toBe(true);
  });
});

describe("a lane post that is refused", () => {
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

  it.each(["", "2026-03-"])(
    "dispatches nothing when the time of the last post reads %j",
    async (last) => {
      const lane = posting({ last });

      expect(await lane.publish()).toEqual({
        ok: false,
        stderr: [
          `Nothing is dispatched: ${STAMP} holds no time, so the age of the last lane post is not known. If the last post is more than 10 minutes old, delete the file and run the command again.\n`,
        ],
      });
      expect(lane.run).not.toHaveBeenCalled();
    },
  );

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
