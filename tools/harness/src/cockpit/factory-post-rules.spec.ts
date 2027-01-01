import { describe, expect, it, vi } from "vitest";
import { dispatchedOf, FACTORY_POST, type PostInput } from "./lane-post.js";

vi.mock("./lane-publish.js", () => ({ checkedLaneRecordOf: vi.fn() }));

const NOW = "2026-03-04T10:00:00.000Z";
const HOST = "/host/.kore/locks";
const STAMP = `${HOST}/cockpit-factory-posted-at`;
const FLAG_PATH = "infra/environments/nonprod/flags/undercurrent.json";
const RECORD = { schemaVersion: 1 };
const flags = (value: unknown, name = "undercurrent.cockpit-factory") =>
  JSON.stringify({ flags: { [name]: value } });

interface Fake {
  here?: string;
  main?: string;
  files?: Record<string, string>;
  runs?: unknown[];
  runAnswer?: string;
  dispatchedAnswer?: string;
  acceptRun?: number[];
  env?: Record<string, string | undefined>;
}

function posting({ here = flags(true), main = flags(true), ...fake }: Fake) {
  const files = new Map(Object.entries(fake.files ?? {}));
  files.set(`/repo/${FLAG_PATH}`, here);
  const runs: unknown[] = [...(fake.runs ?? [])];
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    if (args[0] === "api") {
      return { code: 0, stdout: main, stderr: "" };
    }
    if (args[0] === "run" && args[1] === "list") {
      return { code: 0, stdout: JSON.stringify(runs), stderr: "" };
    }
    if (args[0] === "run" && args[1] === "view") {
      return {
        code: 0,
        stdout: `The ingest API answered with status ${fake.runAnswer ?? "202"}.`,
        stderr: "",
      };
    }
    if (args[0] === "workflow") {
      runs.unshift({
        databaseId: 101,
        status: "completed",
        conclusion: "success",
        url: "https://github.com/corekraft/kore/actions/runs/101",
        displayTitle: "cockpit-factory-post",
        createdAt: NOW,
      });
      if (fake.dispatchedAnswer !== undefined) {
        fake.runAnswer = fake.dispatchedAnswer;
      }
    }
    return { code: 0, stdout: "", stderr: "" };
  });
  const input = {
    fs: {
      exists: async (path: string) => files.has(path),
      readFile: async (path: string) => files.get(path)!,
      writeFile: async (path: string, text: string) =>
        void files.set(path, text),
      createFile: async (path: string, text: string) =>
        void files.set(path, text),
      readdir: async (directory: string) =>
        [...files.keys()]
          .filter((path) => path.startsWith(`${directory}/`))
          .map((path) => path.slice(directory.length + 1)),
      remove: async (path: string) => void files.delete(path),
    },
    runner: { run },
    clock: { now: () => new Date(NOW), sleep: async () => undefined },
    env: fake.env ?? { HOME: "/host" },
    root: "/repo",
    acceptRun: fake.acceptRun,
  } as unknown as PostInput;
  const dispatches = () =>
    run.mock.calls.filter(([, args]) => args[0] === "workflow");
  const post = () => dispatchedOf(input, RECORD, FACTORY_POST);
  return { post, files, dispatches };
}

describe("the send of the factory record", () => {
  it("dispatches cockpit-factory-post.yml on main once, and keeps its own time of the post", async () => {
    const sender = posting({});

    expect(await sender.post()).toEqual({
      ok: true,
      stdout:
        "Dispatched cockpit-factory-post.yml. Read the status of the post with `gh run list --workflow cockpit-factory-post.yml`.\n",
    });
    expect(sender.dispatches().map(([, args]) => args)).toEqual([
      [
        "workflow",
        "run",
        "cockpit-factory-post.yml",
        "--repo",
        "corekraft/kore",
        "--ref",
        "main",
        "-f",
        `record=${JSON.stringify(RECORD)}`,
      ],
    ]);
    expect(sender.files.get(STAMP)).toBe(NOW);
    expect([...sender.files.keys()]).toEqual([`/repo/${FLAG_PATH}`, STAMP]);
  });

  it.each([
    ["off in this checkout", { here: flags(false) }],
    ["a string in this checkout", { here: flags("true") }],
    ["off on main", { main: flags(false) }],
    [
      "on only for the lane post",
      { here: flags(true, "undercurrent.cockpit-lane-publish") },
    ],
  ])("dispatches nothing when the flag is %s", async (_case, fake) => {
    const sender = posting(fake);

    const outcome = await sender.post();

    expect(outcome.stderr?.[0]).toMatch(
      /^Nothing is dispatched: .*undercurrent\.cockpit-factory to true/,
    );
    expect(sender.dispatches()).toEqual([]);
  });
});

describe("the lock and the gap of the factory post", () => {
  it("dispatches nothing within 4 minutes of the last factory post", async () => {
    const last = "2026-03-04T09:57:01.000Z";
    const sender = posting({ files: { [STAMP]: last } });

    expect(await sender.post()).toEqual({
      ok: false,
      stderr: [
        `The last factory post was at ${last}. The factory posts at most once in 4 minutes. Run the command again after 2026-03-04T10:01:01.000Z.\n`,
      ],
    });
    expect(sender.dispatches()).toEqual([]);
  });

  it("does not count a lane post or a lane lock against the factory", async () => {
    const sender = posting({
      files: {
        [`${HOST}/cockpit-lane-posted-at`]: NOW,
        [`${HOST}/cockpit-lane-post.lock.${Date.parse(NOW)}`]: NOW,
      },
    });

    expect((await sender.post()).ok).toBe(true);
  });

  it("dispatches nothing while another factory post holds the lock", async () => {
    const lock = `${HOST}/cockpit-factory-post.lock.${Date.parse(NOW) - 1000}`;
    const sender = posting({ files: { [lock]: NOW } });

    const outcome = await sender.post();

    expect(outcome.stderr?.[0]).toContain(
      `the lock file ${lock} exists, so a factory post runs or a stopped one left the file`,
    );
    expect(outcome.stderr?.[0]).toContain("no other factory-publish run");
    expect(sender.dispatches()).toEqual([]);
  });

  it("dispatches nothing when another host posted the factory under 4 minutes ago", async () => {
    const sender = posting({
      runs: [
        {
          databaseId: 9,
          status: "completed",
          conclusion: "success",
          url: "https://github.com/corekraft/kore/actions/runs/9",
          displayTitle: "cockpit-factory-post",
          createdAt: "2026-03-04T09:58:00.000Z",
        },
      ],
    });

    expect(await sender.post()).toEqual({
      ok: false,
      stderr: [
        "The last factory post was at 2026-03-04T09:58:00.000Z. The factory posts at most once in 4 minutes. Run the command again after 2026-03-04T10:02:00.000Z. See https://github.com/corekraft/kore/actions/runs/9.\n",
      ],
    });
    expect(sender.dispatches()).toEqual([]);
  });
});

describe("the answers and the hold of the factory post", () => {
  const earlier = {
    databaseId: 9,
    status: "completed",
    conclusion: "success",
    url: "https://github.com/corekraft/kore/actions/runs/9",
    displayTitle: "cockpit-factory-post",
    createdAt: "2026-03-04T09:50:00.000Z",
  };

  it("dispatches nothing when an earlier run answered other than 202", async () => {
    const sender = posting({ runs: [earlier], runAnswer: "500" });
    const outcome = await sender.post();

    expect(outcome.ok).toBe(false);
    expect(outcome.stderr?.join("")).toContain("status 500");
    expect(sender.dispatches()).toEqual([]);
  });

  it("stops after the dispatch when its run answers other than 202", async () => {
    const sender = posting({ runAnswer: "500" });
    const outcome = await sender.post();

    expect(outcome).toMatchObject({ ok: false, maybeDispatched: true });
    expect(outcome.ok ? "" : outcome.stderr.join("")).toContain("status 500");
    expect(sender.dispatches()).toHaveLength(1);
  });

  it("dispatches once after the operator reads the failed run and fixes the cause", async () => {
    const sender = posting({
      runs: [earlier],
      runAnswer: "500",
      dispatchedAnswer: "202",
      acceptRun: [9],
    });
    const outcome = await sender.post();

    expect(outcome.ok).toBe(true);
    expect(sender.dispatches()).toHaveLength(1);
  });

  it("dispatches nothing when a hold file is in the lanes folder", async () => {
    const hold = "/host/lanes/cockpit-post.hold";
    const sender = posting({ files: { [hold]: "" } });
    const outcome = await sender.post();

    expect(outcome.ok).toBe(false);
    expect(outcome.stderr?.join("")).toContain(hold);
    expect(sender.dispatches()).toEqual([]);
  });

  it.each([
    ["unset", {}],
    ["empty", { HOME: "" }],
  ])(
    "dispatches nothing when HOME is %s and no lanes folder is named",
    async (_case, env) => {
      const sender = posting({ env });
      const outcome = await sender.post();

      expect(outcome).toEqual({
        ok: false,
        stderr: [
          "Nothing is dispatched: HOME is not set, so the hold files cannot be checked. Set HOME to the home folder of the agent user, then run the command again.\n",
        ],
      });
      expect(sender.dispatches()).toEqual([]);
    },
  );
});
