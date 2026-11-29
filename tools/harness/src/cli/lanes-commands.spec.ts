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
});

describe("lanes sync --dry-run", () => {
  it("prints each planned write as its text line, and applies nothing", async () => {
    const { run, runner, out } = harness({ "dry-run": true });
    expect(await run()).toBe(0);
    expect(out()).toBe("create line\nclose line\n");
    expect(lanes.applyWrites).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
    expect(lanes.readLanesInput).toHaveBeenCalledWith(runner, "/repo");
  });

  it("prints the same writes as one JSON array under --json", async () => {
    const { run, out } = harness({ "dry-run": true }, true);
    expect(await run()).toBe(0);
    expect(JSON.parse(out())).toEqual([CREATE, CLOSE]);
    expect(lanes.applyWrites).not.toHaveBeenCalled();
  });

  it("says there is nothing to write, in text and as an empty array in JSON", async () => {
    lanes.planSync.mockReturnValue([]);
    const text = harness({ "dry-run": true });
    await text.run();
    expect(text.out()).toBe("no writes\n");
    const json = harness({ "dry-run": true }, true);
    await json.run();
    expect(json.out()).toBe("[]\n");
  });
});

describe("lanes sync", () => {
  it("applies every planned write in order through the runner, printing each as it lands", async () => {
    const { run, runner, out } = harness({});
    lanes.applyWrites.mockImplementation(
      async (
        _runner: unknown,
        _root: string,
        writes: BdWrite[],
        done: (w: BdWrite) => void,
      ) => {
        for (const write of writes) {
          done(write);
        }
      },
    );
    expect(await run()).toBe(0);
    expect(lanes.applyWrites).toHaveBeenCalledWith(
      runner,
      "/repo",
      [CREATE, CLOSE],
      expect.any(Function),
    );
    expect(out()).toBe("create line\nclose line\n");
  });

  it("prints the applied writes as one JSON array under --json, once they all land", async () => {
    const { run, out } = harness({}, true);
    expect(await run()).toBe(0);
    expect(JSON.parse(out())).toEqual([CREATE, CLOSE]);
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
    expect(out()).toBe("");
  });

  it("reports a stopped run as one JSON error object under --json", async () => {
    lanes.applyWrites.mockRejectedValue(new LanesError("stopped"));
    const { run, err } = harness({}, true);
    expect(await run()).toBe(1);
    expect(err()).toBe(`${JSON.stringify({ error: "stopped" })}\n`);
  });

  it("lets an error that is not a LanesError propagate, since it is a bug", async () => {
    lanes.applyWrites.mockRejectedValue(new Error("unexpected"));
    await expect(harness({}).run()).rejects.toThrow("unexpected");
  });
});
