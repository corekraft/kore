import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanesError, resolveBdDatabase } from "../lanes/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import { bdPriorities, priorityByIssue } from "./queue-bd.js";
import { QueueError } from "./queue-error.js";

// The database resolver is another unit's (ADR 0098): the spec fixes the path it names. LanesError
// stays real, so the spec can throw the error the resolver throws.
vi.mock("../lanes/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveBdDatabase: vi.fn(),
}));

const DB = "/repo/.beads/embeddeddolt";
const ROOT = "/repo";
const LIST = [
  "--db",
  DB,
  "list",
  "--all",
  "--flat",
  "--brief",
  "--json",
  "--limit",
  "0",
];

const item = (
  labels: string[],
  priority?: number,
): Record<string, unknown> => ({
  id: "kore-1",
  labels,
  ...(priority === undefined ? {} : { priority }),
});

describe("priorityByIssue", () => {
  it("maps each issue's gh label to its bd item's priority", () => {
    const priorities = priorityByIssue([
      item(["lane-graph", "gh-1"], 0),
      item(["gh-2", "owner-action"], 1),
    ]);
    expect([...priorities]).toEqual([
      [1, 0],
      [2, 1],
    ]);
  });

  it("gives an item with no priority the default, 2, as lanes sync does", () => {
    expect([...priorityByIssue([item(["gh-7"])])]).toEqual([[7, 2]]);
  });

  it("skips an item that carries no gh label, since GitHub does not mirror it", () => {
    expect([...priorityByIssue([item(["lane-graph"], 0)])]).toEqual([]);
  });

  it("keeps the first item named for an issue, so a duplicate never changes the answer", () => {
    const priorities = priorityByIssue([item(["gh-3"], 1), item(["gh-3"], 0)]);
    expect(priorities.get(3)).toBe(1);
  });

  it("ignores a row that is not an object", () => {
    expect([...priorityByIssue([null, "x", item(["gh-4"], 2)])]).toEqual([
      [4, 2],
    ]);
  });
});

/** A fake runner that answers the bd list and fails the spec on any other call. */
function fakeBd(list: RunResult) {
  const run = vi.fn<Runner["run"]>((command, args) => {
    if (command === "bd" && args.includes("list")) {
      return Promise.resolve(list);
    }
    throw new Error(
      `bdPriorities asked for an unexpected call: ${command} ${args.join(" ")}`,
    );
  });
  return { run, runner: { run } as Runner };
}

const ok = (stdout: string): RunResult => ({ stdout, stderr: "", code: 0 });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(resolveBdDatabase).mockResolvedValue(DB);
});

describe("bdPriorities", () => {
  it("reads the bd list of the named database in the checkout and maps the priorities", async () => {
    const { run, runner } = fakeBd(ok(JSON.stringify([item(["gh-5"], 1)])));
    expect([...(await bdPriorities(runner, ROOT))]).toEqual([[5, 1]]);
    expect(resolveBdDatabase).toHaveBeenCalledWith(runner, ROOT);
    expect(run).toHaveBeenCalledWith("bd", LIST, { cwd: ROOT });
  });

  it("makes only the bd list read, never a write", async () => {
    const { run, runner } = fakeBd(ok("[]"));
    await bdPriorities(runner, ROOT);
    expect(run.mock.calls.map(([, args]) => args[2])).toEqual(["list"]);
  });

  it("turns the resolver's reason and fix into a queue error, so the command reports it", async () => {
    const { runner } = fakeBd(ok("[]"));
    vi.mocked(resolveBdDatabase).mockRejectedValue(
      new LanesError("bd where found no database"),
    );
    const failure = await bdPriorities(runner, ROOT).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(QueueError);
    expect((failure as Error).message).toBe("bd where found no database");
  });

  it("names the database and the fix when bd list fails", async () => {
    const { runner } = fakeBd({ stdout: "", stderr: "boom", code: 1 });
    await expect(bdPriorities(runner, ROOT)).rejects.toThrow(
      `bd list failed in bd database ${DB}: boom`,
    );
  });

  it("refuses bd output that is not a JSON list, naming what to run by hand", async () => {
    const { runner } = fakeBd(ok("not json"));
    await expect(bdPriorities(runner, ROOT)).rejects.toThrow(
      "bd list returned unreadable output, not a JSON list",
    );
  });
});
