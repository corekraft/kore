import { describe, expect, it, vi } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-post.js";
import { checkedLaneRecordOf } from "./lane-publish.js";

vi.mock("./lane-publish.js", () => ({ checkedLaneRecordOf: vi.fn() }));

const NOW = "2026-03-04T10:00:00.000Z";
const HOST = "/host/.kore/locks";
const STAMP = `${HOST}/cockpit-lane-posted-at`;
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
  { timeoutMs: 60_000 },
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
  mainSilent?: boolean;
  lastActivityAt?: string;
  staleMs?: number;
  record?: object;
}

const answer = (stdout: string, stderr?: string) => ({
  code: stderr === undefined ? 0 : 1,
  stdout,
  stderr: stderr ?? "",
});

function posting(fake: Fake = {}) {
  vi.mocked(checkedLaneRecordOf).mockResolvedValue({
    ok: true,
    record: (fake.record ??
      (fake.lastActivityAt === undefined
        ? RECORD
        : { ...RECORD, lastActivityAt: fake.lastActivityAt })) as never,
    notices: [],
  });
  const { flagFile = flags(true), main = flags(true) } = fake;
  const files = new Map(fake.last === undefined ? [] : [[STAMP, fake.last]]);
  if (flagFile !== null) {
    files.set(FLAGS, flagFile);
  }
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    if (args[0] !== "api") {
      return answer("", fake.gh);
    }
    return fake.mainSilent === true
      ? { code: 124, stdout: "", stderr: "timed out" }
      : answer(main, fake.mainError);
  });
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
      readdir: async (directory: string) =>
        [...files.keys()]
          .filter((path) => path.startsWith(`${directory}/`))
          .map((path) => path.slice(directory.length + 1)),
      remove: async (path: string) => void files.delete(path),
    },
    runner: { run },
    clock: { now: () => new Date(NOW), sleep },
    env: { HOME: "/host" },
    root: "/repo",
    dryRun: fake.dryRun ?? false,
    staleMs: fake.staleMs,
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

  it("says which title it replaced, on a dry run and on a post", async () => {
    for (const dryRun of [true, false]) {
      const lane = posting({ dryRun });
      vi.mocked(checkedLaneRecordOf).mockResolvedValue({
        ok: true,
        record: RECORD as never,
        notices: ["replaced\n"],
      });

      expect(await lane.publish()).toMatchObject({
        ok: true,
        stderr: ["replaced\n"],
      });
    }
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
        { timeoutMs: 60_000 },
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
        `Nothing is dispatched: ${FLAGS} does not set undercurrent.cockpit-lane-publish to true, or the file is missing or is not JSON. Do not post while the flag is off or the file cannot be read. A flag goes on only after its proof is recorded: merge one change that sets it to true in that file and adds its entry, with that proof, to infra/activations.yaml.\n`,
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

describe("a lane row whose last activity is old", () => {
  it("refuses a row whose last activity is 30 minutes old", async () => {
    const lane = posting({
      lastActivityAt: "2026-03-04T09:30:00.000Z",
      staleMs: 1_800_000,
    });

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [
        "Nothing is dispatched: the last activity of the lane, 2026-03-04T09:30:00.000Z, is 30 minutes old or older, so the post is withheld and the screen marks the row silent. If the lane is active, update undercurrent-lead.state or handoff/undercurrent-lead.md, then run the command again.\n",
      ],
    });
    expect(lane.dispatches()).toEqual([]);
  });

  it("posts a row whose last activity is 29 minutes old", async () => {
    const lane = posting({
      lastActivityAt: "2026-03-04T09:31:00.000Z",
      staleMs: 1_800_000,
    });

    expect((await lane.publish()).ok).toBe(true);
  });
});

describe("a lane post that is refused", () => {
  it("refuses a second post within 4 minutes", async () => {
    const lane = posting({ last: "2026-03-04T09:57:00.000Z" });

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [
        "The last lane post was at 2026-03-04T09:57:00.000Z. A lane posts at most once in 4 minutes. Run the command again after 2026-03-04T10:01:00.000Z.\n",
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
          `Nothing is dispatched: ${STAMP} holds no time, so the age of the last lane post is not known. If the last post is more than 4 minutes old, delete the file and run the command again.\n`,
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
        "gh did not dispatch cockpit-lane-post.yml: not signed in. Run the command again after you fix that cause. If gh says that it is not signed in, run `gh auth status`.\n",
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
      expect([...lane.files.keys()]).toEqual([FLAGS]);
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

describe("a read of the flag on main that does not answer", () => {
  it("is named with its fix, and nothing is dispatched", async () => {
    const lane = posting({ mainSilent: true });

    expect(await lane.publish()).toEqual({
      ok: false,
      stderr: [
        `Nothing is dispatched: gh did not answer in 60 seconds, so ${FLAG_PATH} on main is not read. Run \`gh auth status\`, then run the command again.\n`,
      ],
    });
    expect(lane.run.mock.calls).toHaveLength(1);
  });
});

const bytes = (record: object) => Buffer.byteLength(JSON.stringify(record));
const sized = (size: number) => ({
  ...RECORD,
  pad: "x".repeat(size - bytes({ ...RECORD, pad: "" })),
});

describe("the size of a lane record", () => {
  it("dispatches a record of 6144 bytes", async () => {
    const lane = posting({ record: sized(6144) });

    expect((await lane.publish()).ok).toBe(true);
  });

  it.each([sized(6145), { ...RECORD, pad: "é".repeat(3100) }])(
    "refuses a record above 6144 bytes before the dispatch, with its fix",
    async (record) => {
      const lane = posting({ record });

      expect(await lane.publish()).toEqual({
        ok: false,
        stderr: [
          `Nothing is dispatched: the lane record is ${bytes(record)} bytes, and a lane record is at most 6144 bytes. Read what is long with \`harness cockpit lane-publish --dry-run\`, shorten the Cockpit lines in handoff/undercurrent-lead.md or the pull request titles, then run the command again.\n`,
        ],
      });
      expect(lane.dispatches()).toEqual([]);
    },
  );
});
