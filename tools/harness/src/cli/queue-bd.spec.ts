import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LanesError,
  NoBdDatabaseError,
  resolveBdDatabase,
} from "../lanes/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import { bdPriorities, priorityByIssue } from "./queue-bd.js";
import { QueueError } from "./queue-error.js";

vi.mock("../lanes/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveBdDatabase: vi.fn(),
}));

const DB = "/repo/.beads/embeddeddolt";
const ROOT = "/repo";
const NO_WORKSPACE_LINE =
  "no bd workspace on this host; ranking by GitHub data only, bd priority treated as 2\n";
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

function fakeBd(list: RunResult) {
  const run = vi.fn<Runner["run"]>((command, args) => {
    if (command === "bd" && args.includes("list")) {
      return Promise.resolve(list);
    }
    throw new Error(
      `bdPriorities asked for an unexpected call: ${command} ${args.join(" ")}`,
    );
  });
  const runner: Runner = { run };
  const stderr = vi.fn<(text: string) => void>();
  return { run, runner, stderr, deps: { runner, stderr } };
}

const ok = (stdout: string): RunResult => ({ stdout, stderr: "", code: 0 });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(resolveBdDatabase).mockResolvedValue(DB);
});

describe("bdPriorities", () => {
  it("reads the bd list of the named database in the checkout and maps the priorities", async () => {
    const { run, runner, deps } = fakeBd(
      ok(JSON.stringify([item(["gh-5"], 1)])),
    );
    expect([...(await bdPriorities(deps, ROOT))]).toEqual([[5, 1]]);
    expect(resolveBdDatabase).toHaveBeenCalledWith(runner, ROOT);
    expect(run).toHaveBeenCalledWith("bd", LIST, { cwd: ROOT });
  });

  it("makes only the bd list read, never a write", async () => {
    const { run, deps } = fakeBd(ok("[]"));
    await bdPriorities(deps, ROOT);
    expect(run.mock.calls.map(([, args]) => args[2])).toEqual(["list"]);
  });

  it("prints no fallback line when the host has a bd workspace", async () => {
    const { deps, stderr } = fakeBd(ok("[]"));
    await bdPriorities(deps, ROOT);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("ranks by GitHub data alone and prints one line when the host has no bd workspace", async () => {
    const { run, deps, stderr } = fakeBd(ok("[]"));
    vi.mocked(resolveBdDatabase).mockRejectedValue(
      new NoBdDatabaseError(
        "bd where found no database for /repo: No active beads workspace found.",
      ),
    );
    expect([...(await bdPriorities(deps, ROOT))]).toEqual([]);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr).toHaveBeenCalledWith(NO_WORKSPACE_LINE);
    expect(run).not.toHaveBeenCalled();
  });

  it("keeps failing when bd where names a workspace it cannot read, since that workspace exists", async () => {
    const { run, deps, stderr } = fakeBd(ok("[]"));
    vi.mocked(resolveBdDatabase).mockRejectedValue(
      new LanesError("bd where named no database path for /repo"),
    );
    const failure = bdPriorities(deps, ROOT);
    await expect(failure).rejects.toBeInstanceOf(QueueError);
    await expect(failure).rejects.toThrow(
      "bd where named no database path for /repo",
    );
    expect(stderr).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("turns the resolver's reason and fix into a queue error, so the command reports it", async () => {
    const { deps } = fakeBd(ok("[]"));
    vi.mocked(resolveBdDatabase).mockRejectedValue(
      new LanesError("bd where found no database"),
    );
    const failure = bdPriorities(deps, ROOT);
    await expect(failure).rejects.toBeInstanceOf(QueueError);
    await expect(failure).rejects.toThrow("bd where found no database");
  });

  it("names the database and the fix when bd list fails", async () => {
    const { deps } = fakeBd({ stdout: "", stderr: "boom", code: 1 });
    await expect(bdPriorities(deps, ROOT)).rejects.toThrow(
      `bd list failed in bd database ${DB}: boom`,
    );
  });

  it("refuses bd output that is not a JSON list, naming what to run by hand", async () => {
    const { deps } = fakeBd(ok("not json"));
    await expect(bdPriorities(deps, ROOT)).rejects.toThrow(
      "bd list returned unreadable output, not a JSON list",
    );
  });
});
