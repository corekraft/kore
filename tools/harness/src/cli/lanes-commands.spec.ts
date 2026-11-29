import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import {
  LanesError,
  type BdWrite,
  type LanesSyncInput,
} from "../lanes/index.js";
import { lanesCommands } from "./lanes-commands.js";

const lanes = vi.hoisted(() => ({
  readLanesInput: vi.fn(),
  planSync: vi.fn(),
  applyWrites: vi.fn(),
  describeWrite: vi.fn(),
  resolveBdDatabase: vi.fn(),
}));

// The reader, planner and applier are mocked (ADR 0098); the error class stays real so `instanceof` holds.
vi.mock("../lanes/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...lanes,
}));

const INPUT: LanesSyncInput = { issues: [], prs: [], bd: [] };
const CREATE: BdWrite = {
  op: "create",
  id: "kore-1",
  title: "#1 one",
  priority: 2,
  labels: ["gh-1"],
  externalRef: "gh-1",
  description: "d",
};
const CLOSE: BdWrite = { op: "close", id: "kore-2", reason: "closed" };
const DB = "/repo/.beads/embeddeddolt";
const NAMED = `bd database: ${DB}\n`;
/** The database line under --json: one JSON object on stderr, like the error object. */
const NAMED_JSON = `${JSON.stringify({ database: DB })}\n`;

function harness(options: Record<string, string | boolean>, json = false) {
  const out: string[] = [];
  const err: string[] = [];
  const runner = { run: vi.fn() };
  const context = contextWith(
    {
      runner,
      root: () => Promise.resolve("/repo"),
      stdout: (text: string) => out.push(text),
      stderr: (text: string) => err.push(text),
    },
    options,
    json,
  );
  const run = () => lanesCommands.sync.run(context);
  return { run, runner, out: () => out.join(""), err: () => err.join("") };
}

beforeEach(() => {
  vi.resetAllMocks();
  lanes.readLanesInput.mockResolvedValue(INPUT);
  lanes.planSync.mockReturnValue([CREATE, CLOSE]);
  lanes.describeWrite.mockImplementation((write: BdWrite) =>
    write.op === "create" ? "create line" : "close line",
  );
  lanes.applyWrites.mockResolvedValue(undefined);
  lanes.resolveBdDatabase.mockResolvedValue(DB);
});

describe("lanes sync --dry-run", () => {
  it("names the bd database, then prints each planned write as its text line, and applies nothing", async () => {
    const { run, runner, out } = harness({ "dry-run": true });
    expect(await run()).toBe(0);
    expect(out()).toBe(`${NAMED}create line\nclose line\n`);
    expect(lanes.applyWrites).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
    expect(lanes.readLanesInput).toHaveBeenCalledWith(runner, "/repo", DB);
  });

  it("prints the same writes as one JSON array under --json, and names the database on stderr", async () => {
    const { run, out, err } = harness({ "dry-run": true }, true);
    expect(await run()).toBe(0);
    expect(JSON.parse(out())).toEqual([CREATE, CLOSE]);
    expect(err()).toBe(NAMED_JSON);
    expect(lanes.applyWrites).not.toHaveBeenCalled();
  });

  it("says there is nothing to write, in text and as an empty array in JSON", async () => {
    lanes.planSync.mockReturnValue([]);
    const text = harness({ "dry-run": true });
    await text.run();
    expect(text.out()).toBe(`${NAMED}no writes\n`);
    const json = harness({ "dry-run": true }, true);
    await json.run();
    expect(json.out()).toBe("[]\n");
  });
});

describe("lanes sync", () => {
  it("resolves the bd database once, in the checkout, and hands that one path to the reader and the applier", async () => {
    const { run, runner } = harness({});
    expect(await run()).toBe(0);
    expect(lanes.resolveBdDatabase).toHaveBeenCalledTimes(1);
    expect(lanes.resolveBdDatabase).toHaveBeenCalledWith(runner, "/repo");
    expect(lanes.readLanesInput).toHaveBeenCalledWith(runner, "/repo", DB);
    expect(lanes.applyWrites).toHaveBeenCalledWith(
      runner,
      "/repo",
      DB,
      [CREATE, CLOSE],
      expect.any(Function),
    );
  });

  it("names the bd database before the first write lands, then prints each write as it lands", async () => {
    const { run, out } = harness({});
    lanes.applyWrites.mockImplementation(
      async (
        _runner: unknown,
        _root: string,
        _database: string,
        writes: BdWrite[],
        done: (w: BdWrite) => void,
      ) => {
        expect(out()).toBe(NAMED);
        for (const write of writes) {
          done(write);
        }
      },
    );
    expect(await run()).toBe(0);
    expect(out()).toBe(`${NAMED}create line\nclose line\n`);
  });

  it("prints the applied writes as one JSON array under --json, once they all land, with the database on stderr", async () => {
    const { run, out, err } = harness({}, true);
    expect(await run()).toBe(0);
    expect(JSON.parse(out())).toEqual([CREATE, CLOSE]);
    expect(err()).toBe(NAMED_JSON);
  });
});

describe("lanes sync failures", () => {
  it("exits 1 when bd names no database, and reads and writes nothing", async () => {
    lanes.resolveBdDatabase.mockRejectedValue(
      new LanesError("bd where found no database for /repo: none."),
    );
    const { run, err, out } = harness({});
    expect(await run()).toBe(1);
    expect(err()).toBe("bd where found no database for /repo: none.\n");
    expect(out()).toBe("");
    expect(lanes.readLanesInput).not.toHaveBeenCalled();
    expect(lanes.applyWrites).not.toHaveBeenCalled();
  });

  it("exits 1 on a stopped run and names the failure on stderr", async () => {
    lanes.applyWrites.mockRejectedValue(
      new LanesError(
        "lanes sync stopped at close kore-2: bd close failed: boom",
      ),
    );
    const { run, err, out } = harness({});
    expect(await run()).toBe(1);
    expect(err()).toBe(
      "lanes sync stopped at close kore-2: bd close failed: boom\n",
    );
    expect(out()).toBe(NAMED);
  });

  it("reports a stopped run as one JSON error object under --json", async () => {
    lanes.applyWrites.mockRejectedValue(new LanesError("stopped"));
    const { run, err } = harness({}, true);
    expect(await run()).toBe(1);
    expect(err()).toBe(
      `${NAMED_JSON}${JSON.stringify({ error: "stopped" })}\n`,
    );
  });

  it("lets an error that is not a LanesError propagate, since it is a bug", async () => {
    lanes.applyWrites.mockRejectedValue(new Error("unexpected"));
    await expect(harness({}).run()).rejects.toThrow("unexpected");
  });
});
