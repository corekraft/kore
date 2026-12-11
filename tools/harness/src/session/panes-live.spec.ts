import { describe, expect, it, vi } from "vitest";
import type { Terminal } from "../terminal/index.js";
import type { BriefKeeper } from "./panes-brief.js";
import { panesOf } from "./panes-live.js";

const SESSION_ARGV = [
  "node",
  "harness.mjs",
  "session",
  "exec",
  "--role",
  "issue",
];

function terminal(overrides: Partial<Terminal> = {}): Terminal {
  return {
    id: "t1",
    state: "live",
    status: "idle",
    labels: { "kore-session": "issue-1" },
    cwd: "/repo/.claude/worktrees/issue-1",
    argv: SESSION_ARGV,
    parent: "t0",
    ...overrides,
  };
}

function keeper(): BriefKeeper {
  return { note: vi.fn(), keep: vi.fn() };
}

describe("panesOf lists the live terminals that carry a session label, as panes", () => {
  it("names a live labelled terminal as a pane, with its name, folder, labels, parent and launch", () => {
    expect(panesOf([terminal()], keeper())).toEqual([
      {
        terminal: "t1",
        name: "issue-1",
        cwd: "/repo/.claude/worktrees/issue-1",
        labels: { "kore-session": "issue-1" },
        parent: "t0",
        launch: { manual: expect.any(String) },
      },
    ]);
  });

  it("skips a terminal that has finished", () => {
    expect(panesOf([terminal({ state: "finished" })], keeper())).toEqual([]);
  });

  it("skips a terminal with no session label", () => {
    expect(panesOf([terminal({ labels: {} })], keeper())).toEqual([]);
  });

  it("hands each pane's terminal to the brief keeper, so it can note an inline brief", () => {
    const note = vi.fn();
    const listed = terminal();

    panesOf([listed], { note, keep: vi.fn() });

    expect(note).toHaveBeenCalledExactlyOnceWith(listed);
  });

  it("notes no brief for a terminal that is not a pane", () => {
    const note = vi.fn();

    panesOf([terminal({ state: "finished" })], { note, keep: vi.fn() });

    expect(note).not.toHaveBeenCalled();
  });
});
