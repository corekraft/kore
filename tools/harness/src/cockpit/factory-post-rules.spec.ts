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
}

function posting({ here = flags(true), main = flags(true), ...fake }: Fake) {
  const files = new Map(Object.entries(fake.files ?? {}));
  files.set(`/repo/${FLAG_PATH}`, here);
  const run = vi.fn(async (_command: string, args: readonly string[]) => ({
    code: 0,
    stdout: args[0] === "api" ? main : "",
    stderr: "",
  }));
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
    env: { HOME: "/host" },
    root: "/repo",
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
  it("dispatches nothing within 10 minutes of the last factory post", async () => {
    const last = "2026-03-04T09:50:01.000Z";
    const sender = posting({ files: { [STAMP]: last } });

    expect(await sender.post()).toEqual({
      ok: false,
      stderr: [
        `The last factory post was at ${last}. The factory posts at most once in 10 minutes. Run the command again after 2026-03-04T10:00:01.000Z.\n`,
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
});
