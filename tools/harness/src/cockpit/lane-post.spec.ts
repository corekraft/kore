import { describe, expect, it, vi } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-post.js";
import { checkedLaneRecordOf } from "./lane-publish.js";

vi.mock("./lane-publish.js", () => ({ checkedLaneRecordOf: vi.fn() }));

const NOW = "2026-03-04T10:00:00.000Z";
const HOST = "/host/.kore/locks";
const STAMP = `${HOST}/cockpit-lane-posted-at`;
const LOCK = `${HOST}/cockpit-lane-post.lock`;
const RECORD = { name: "undercurrent" };
const FLAG_PATH = "infra/environments/nonprod/flags/undercurrent.json";
const FLAGS = `/repo/${FLAG_PATH}`;
const MAIN_READ = [
  "gh",
  [
    "api",
    `repos/corekraft/kore/contents/${FLAG_PATH}?ref=main`,
    "-H",
    "Accept: application/vnd.github.raw+json",
  ],
];
const flags = (value: unknown) =>
  JSON.stringify({ flags: { "undercurrent.cockpit-lane-publish": value } });

interface Fake {
  dryRun?: boolean;
  last?: string;
  gh?: string;
  flagFile?: string | null;
  main?: string;
  mainError?: string;
  locked?: boolean;
}

const answer = (stdout: string, stderr?: string) => ({
  code: stderr === undefined ? 0 : 1,
  stdout,
  stderr: stderr ?? "",
});

function posting(fake: Fake = {}) {
  vi.mocked(checkedLaneRecordOf).mockResolvedValue({
    ok: true,
    record: RECORD as never,
  });
  const { flagFile = flags(true), main = flags(true) } = fake;
  const files = new Map(fake.last === undefined ? [] : [[STAMP, fake.last]]);
  if (flagFile !== null) {
    files.set(FLAGS, flagFile);
  }
  if (fake.locked) {
    files.set(LOCK, NOW);
  }
  const run = vi.fn(async (_command: string, args: readonly string[]) =>
    args[0] === "api" ? answer(main, fake.mainError) : answer("", fake.gh),
  );
  const sleep = vi.fn(async () => undefined);
  const input = {
    fs: {
      exists: async (path: string) => files.has(path),
      readFile: async (path: string) => files.get(path)!,
      writeFile: async (path: string, text: string) =>
        void files.set(path, text),
      createFile: async (path: string, text: string) => {
        if (files.has(path)) {
          throw Object.assign(new Error("exists"), { code: "EEXIST" });
        }
        files.set(path, text);
      },
      remove: async (path: string) => void files.delete(path),
    },
    runner: { run },
    clock: { now: () => new Date(NOW), sleep },
    env: { HOME: "/host" },
    root: "/repo",
    dryRun: fake.dryRun ?? false,
  } as unknown as LanePublishInput;
  const dispatches = () =>
    run.mock.calls.filter(([, args]) => args[0] === "workflow");
  return { publish: () => lanePublishOf(input), run, sleep, files, dispatches };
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
      MAIN_READ,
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
    expect(lane.dispatches()).toEqual([]);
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
      expect(lane.dispatches()).toEqual([]);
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

describe("the flag on main", () => {
  it.each([
    ["is off", flags(false)],
    ["is the word true", flags("true")],
    ["is not declared", "{}"],
    ["sits in a file that is not JSON", "{"],
  ])(
    "stops the post from a checkout that has it on when it %s",
    async (_case, main) => {
      const lane = posting({ main });

      expect(await lane.publish()).toEqual({
        ok: false,
        stderr: [
          `Nothing is dispatched: ${FLAG_PATH} on main does not set undercurrent.cockpit-lane-publish to true, or is not JSON. A post needs true on main and in this checkout. A dry run prints the record.\n`,
        ],
      });
      expect(lane.dispatches()).toEqual([]);
      expect(lane.files.has(LOCK)).toBe(false);
    },
  );

  it("stops the post when it cannot be read", async () => {
    const lane = posting({ mainError: "HTTP 404\n" });

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [
        `Nothing is dispatched: gh could not read ${FLAG_PATH} on main: HTTP 404. Run \`gh auth status\`, then run the command again.\n`,
      ],
    });
    expect(lane.dispatches()).toEqual([]);
  });
});

describe("one lane post at a time on a host", () => {
  it("refuses while a lock file is there, keeps the file, names it and says when to delete it", async () => {
    const lane = posting({ locked: true });

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [
        `Nothing is dispatched: the lock file ${LOCK} exists, so a lane post runs or a stopped one left the file. It is safe to delete ${LOCK} when no other lane-publish run is active on this host. A stopped run may have posted and not written its time, so also wait 10 minutes after it. Then run the command again.\n`,
      ],
    });
    expect(lane.dispatches()).toEqual([]);
    expect(lane.files.has(LOCK)).toBe(true);
  });

  it("dispatches once when two posts start together", async () => {
    const lane = posting();

    const both = await Promise.all([lane.publish(), lane.publish()]);

    expect(both.filter((each) => each.ok)).toHaveLength(1);
    expect(lane.dispatches()).toHaveLength(1);
  });

  it.each([
    ["a dispatch", {}],
    ["a failed dispatch", { gh: "not signed in" }],
    ["a post that is too early", { last: "2026-03-04T09:51:00.000Z" }],
  ])("removes its lock file after %s", async (_case, fake) => {
    const lane = posting(fake);

    await lane.publish();

    expect(lane.files.has(LOCK)).toBe(false);
  });
});
