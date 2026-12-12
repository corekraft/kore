import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Terminal } from "../terminal/index.js";
import { briefKeeper, keepBrief } from "./panes-brief.js";
import { inlineBriefOf, type InlineBrief } from "./panes-exec-argv.js";
import type { PaneRef } from "./panes-record.js";
import { briefPointer } from "./spawn-hc-brief.js";

vi.mock("./panes-exec-argv.js", () => ({ inlineBriefOf: vi.fn() }));

vi.mock("./spawn-hc-brief.js", () => ({ briefPointer: vi.fn() }));

const BRIEF = "Work the ticket and keep the lead's notes out of the record";
const PATH = "/repo/.kore/brief/issue-1.md";
const POINTER = `the pointer to ${PATH}`;
const SHAPE = ["node", "harness.mjs", "session", "exec", "--name", "issue-1"];
const INLINE: InlineBrief = {
  name: "issue-1",
  brief: BRIEF,
  argv: [...SHAPE, BRIEF],
};
const writePath = () => Promise.resolve(PATH);

function writeError(code: string, message: string): Error {
  return Object.assign(new Error(`${code}: ${message}`), { code });
}

const pane: PaneRef = {
  terminal: "t1",
  name: "issue-1",
  cwd: "/repo/.claude/worktrees/issue-1",
  labels: { "kore-session": "issue-1" },
  parent: "t0",
  launch: { manual: "not the known session exec shape" },
};

function terminal(id: string, argv: string[]): Terminal {
  return {
    id,
    state: "live",
    status: "idle",
    labels: {},
    cwd: "/repo",
    argv,
    parent: "t0",
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(briefPointer).mockReturnValue(POINTER);
});

describe("keepBrief records a pane that passed its brief inline by its brief file", () => {
  it("writes the brief under the pane name, then keeps the pane's fields with the argv that reads that file", async () => {
    const writeBrief = vi.fn(writePath);

    const kept = await keepBrief(pane, INLINE, writeBrief);

    expect(writeBrief).toHaveBeenCalledExactlyOnceWith("issue-1", BRIEF);
    expect(briefPointer).toHaveBeenCalledExactlyOnceWith(PATH);
    expect(kept).toEqual({ ...pane, launch: { argv: [...SHAPE, POINTER] } });
    expect(JSON.stringify(kept)).not.toContain(BRIEF);
  });

  it("names the cause and records no argv when the brief cannot be written", async () => {
    const kept = await keepBrief(pane, INLINE, () =>
      Promise.reject(writeError("EACCES", "permission denied")),
    );

    expect(kept.launch).toEqual({
      manual: expect.stringContaining("EACCES: permission denied"),
    });
    expect(kept.launch).not.toHaveProperty("argv");
  });

  it("tells the owner how to start the pane by hand and what to fix before the next stop", async () => {
    const kept = await keepBrief(pane, INLINE, () =>
      Promise.reject(writeError("EACCES", "permission denied")),
    );

    expect(kept.launch).toEqual({
      manual: expect.stringContaining(
        "Start the pane by hand, and make .kore/brief writable before the next stop",
      ),
    });
  });

  it("rethrows a write error that is not a file-system write failure, so a bug is not reported as a permission problem", async () => {
    await expect(
      keepBrief(pane, INLINE, () =>
        Promise.reject(new TypeError("cannot read properties of undefined")),
      ),
    ).rejects.toThrow("cannot read properties of undefined");
  });

  it("rethrows a failure to build the brief pointer, which is a bug and not a write failure", async () => {
    vi.mocked(briefPointer).mockImplementation(() => {
      throw new Error("pointer template is missing");
    });

    await expect(keepBrief(pane, INLINE, writePath)).rejects.toThrow(
      "pointer template is missing",
    );
  });
});

describe("briefKeeper keeps only a pane whose terminal passed its brief inline", () => {
  it("keeps that pane by its brief file", async () => {
    vi.mocked(inlineBriefOf).mockReturnValue(INLINE);
    const keeper = briefKeeper([terminal("t1", INLINE.argv)], writePath);

    expect((await keeper.keep(pane)).launch).toEqual({
      argv: [...SHAPE, POINTER],
    });
  });

  it("leaves the pane unchanged, and writes nothing, when its terminal did not pass its brief inline", async () => {
    vi.mocked(inlineBriefOf).mockReturnValue(undefined);
    const writeBrief = vi.fn(writePath);
    const keeper = briefKeeper([terminal("t1", SHAPE)], writeBrief);

    expect(await keeper.keep(pane)).toBe(pane);
    expect(writeBrief).not.toHaveBeenCalled();
  });

  it("leaves the pane unchanged when no brief writer is given, or its terminal is not listed", async () => {
    vi.mocked(inlineBriefOf).mockReturnValue(INLINE);

    expect(
      await briefKeeper([terminal("t1", INLINE.argv)], undefined).keep(pane),
    ).toBe(pane);
    expect(
      await briefKeeper([terminal("t2", INLINE.argv)], writePath).keep(pane),
    ).toBe(pane);
  });
});
