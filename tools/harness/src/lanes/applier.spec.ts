import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { applyWrites, bdArgs } from "./applier.js";
import { LanesError } from "./lanes-error.js";
import type { BdWrite } from "./plan.js";
import { describeWrite } from "./render.js";

// render.ts is a same-domain helper with behaviour, so the applier's unit test
// stubs it and asserts only what the applier does with its text.
vi.mock("./render.js", () => ({
  describeWrite: vi.fn(() => "the stubbed write"),
}));

beforeEach(() => {
  vi.mocked(describeWrite).mockClear();
});

const CREATE: BdWrite = {
  op: "create",
  id: "kore-42",
  title: "#42 a title, with a comma",
  priority: 1,
  labels: ["lane-plan18-graph", "gh-42"],
  externalRef: "gh-42",
  description: "- a line that starts with a dash",
};
const BLOCKS: BdWrite = {
  op: "blocks",
  blocked: "kore-12",
  blocker: "kore-11",
};
const CLOSE: BdWrite = { op: "close", id: "kore-7", reason: "why" };
const DB = "/repo/.beads/embeddeddolt";

/** Lets a write of an op the planner never makes reach the applier, as a bug would, without a cast. */
function passesAsWrite(value: unknown): value is BdWrite {
  return typeof value === "object" && value !== null && "op" in value;
}

/** A runner that answers each call with the next result, or success once the results run out. */
function runnerReturning(...results: Partial<RunResult>[]) {
  const run = vi.fn<Runner["run"]>(() => {
    const next = results.shift();
    return Promise.resolve({ stdout: "", stderr: "", code: 0, ...next });
  });
  const runner: Runner = { run };
  return { runner, run };
}

describe("the bd arguments of each write", () => {
  it("creates an item with its id, title, priority, labels and external ref, each as one argument", () => {
    expect(bdArgs(CREATE)).toEqual([
      "create",
      "--id=kore-42",
      "--title=#42 a title, with a comma",
      "--priority=1",
      "--labels=lane-plan18-graph,gh-42",
      "--external-ref=gh-42",
      "--description=- a line that starts with a dash",
      "--silent",
    ]);
  });

  it("adds a blocks edge as `dep add <blocked> <blocker>`, the blocked item first", () => {
    expect(bdArgs(BLOCKS)).toEqual(["dep", "add", "kore-12", "kore-11"]);
  });

  it("closes an item with its reason and --force, so bd closes it even while its mirror still has open blockers", () => {
    expect(bdArgs(CLOSE)).toEqual([
      "close",
      "kore-7",
      "--reason=why",
      "--force",
    ]);
  });

  it("never passes --force to a create or a blocks edge, so only a close can override bd's blockers", () => {
    expect(bdArgs(CREATE)).not.toContain("--force");
    expect(bdArgs(BLOCKS)).not.toContain("--force");
  });

  it("throws a plain Error, not a LanesError, for a write it does not know, since that is a bug to propagate", () => {
    const unknown: unknown = { op: "reopen", id: "kore-1" };
    if (!passesAsWrite(unknown)) {
      throw new Error("the fixture must pass as a write");
    }
    expect(() => bdArgs(unknown)).toThrow(/unknown planned write.*reopen/);
    expect(() => bdArgs(unknown)).not.toThrow(LanesError);
  });
});

describe("applying the writes through the runner", () => {
  it("sends each write to the named bd database once, in the order given, in the checkout's root", async () => {
    const { runner, run } = runnerReturning();
    const applied: BdWrite[] = [];
    await applyWrites(runner, "/repo", DB, [CREATE, BLOCKS, CLOSE], (write) =>
      applied.push(write),
    );
    expect(run.mock.calls).toEqual([
      ["bd", ["--db", DB, ...bdArgs(CREATE)], { cwd: "/repo" }],
      ["bd", ["--db", DB, ...bdArgs(BLOCKS)], { cwd: "/repo" }],
      ["bd", ["--db", DB, ...bdArgs(CLOSE)], { cwd: "/repo" }],
    ]);
    expect(applied).toEqual([CREATE, BLOCKS, CLOSE]);
  });

  it("sends nothing when there are no writes", async () => {
    const { runner, run } = runnerReturning();
    await applyWrites(runner, "/repo", DB, []);
    expect(run).not.toHaveBeenCalled();
  });

  it("stops at the first failed write, names its item, the database and bd's error, and sends no later write", async () => {
    const { runner, run } = runnerReturning(
      {},
      { code: 1, stderr: "prefix does not match the database\n" },
    );
    const applied: BdWrite[] = [];
    const attempt = applyWrites(
      runner,
      "/repo",
      DB,
      [CREATE, BLOCKS, CLOSE],
      (w) => applied.push(w),
    );
    await expect(attempt).rejects.toBeInstanceOf(LanesError);
    await expect(attempt).rejects.toThrow(
      /the stubbed write in bd database \/repo\/\.beads\/embeddeddolt.*prefix does not match the database/,
    );
    expect(run).toHaveBeenCalledTimes(2);
    expect(applied).toEqual([CREATE]);
    expect(describeWrite).toHaveBeenCalledWith(BLOCKS);
  });

  it("applies a close of an item whose bd mirror still has an open blocker, since GitHub closed it, instead of stopping", async () => {
    // bd refuses a plain close of a blocked item and accepts the same close with --force.
    const run = vi.fn<Runner["run"]>((_command, args) => {
      const blockedRefusal =
        args.includes("close") && !args.includes("--force");
      return Promise.resolve(
        blockedRefusal
          ? { stdout: "", stderr: "cannot close blocked issue", code: 1 }
          : { stdout: "", stderr: "", code: 0 },
      );
    });
    const applied: BdWrite[] = [];
    await applyWrites({ run }, "/repo", DB, [CLOSE], (write) =>
      applied.push(write),
    );
    expect(run.mock.calls).toEqual([
      [
        "bd",
        ["--db", DB, "close", "kore-7", "--reason=why", "--force"],
        { cwd: "/repo" },
      ],
    ]);
    expect(applied).toEqual([CLOSE]);
  });

  it("says the earlier writes stayed applied and that a rerun is safe", async () => {
    const { runner } = runnerReturning({ code: 1, stderr: "boom" });
    await expect(applyWrites(runner, "/repo", DB, [CLOSE])).rejects.toThrow(
      /applied.*rerun/,
    );
  });
});

describe("applying a bd-native id", () => {
  it("sends a bd-native id to bd unchanged, one argument each, and the writes land without error", async () => {
    const native: BdWrite[] = [
      { ...CREATE, id: "kore-m7eh" },
      { op: "blocks", blocked: "kore-m7eh", blocker: "kore-11" },
      { op: "close", id: "kore-m7eh", reason: "why" },
    ];
    const { runner, run } = runnerReturning();
    await expect(
      applyWrites(runner, "/repo", DB, native),
    ).resolves.toBeUndefined();
    expect(run.mock.calls).toEqual(
      native.map((write) => [
        "bd",
        ["--db", DB, ...bdArgs(write)],
        { cwd: "/repo" },
      ]),
    );
    expect(run.mock.calls[1]?.[1]).toContain("kore-m7eh");
  });
});
