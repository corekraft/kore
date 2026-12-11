import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Terminal } from "../terminal/index.js";
import { labelsOf, launchOf } from "./panes-launch.js";
import { panesOf } from "./panes-live.js";

vi.mock("./panes-launch.js", () => ({
  labelsOf: vi.fn(),
  launchOf: vi.fn(),
}));

const ARGV = ["node", "harness.mjs", "session", "exec", "--role", "issue"];
const LABELS = { "kore-session": "issue-1", "herdr.space": "kore" };
const PANE_LABELS = { "kore-session": "issue-1" };
const LAUNCH = { argv: ARGV };

function terminal(overrides: Partial<Terminal> = {}): Terminal {
  return {
    id: "t1",
    state: "live",
    labels: LABELS,
    cwd: "/repo/.claude/worktrees/issue-1",
    argv: ARGV,
    parent: "t0",
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(labelsOf).mockReset();
  vi.mocked(labelsOf).mockReturnValue(PANE_LABELS);
  vi.mocked(launchOf).mockReset();
  vi.mocked(launchOf).mockReturnValue(LAUNCH);
});

describe("panesOf lists the live terminals that carry a session label, as panes", () => {
  it("names a live labelled terminal as a pane, with its name, folder, labels, parent and launch", () => {
    expect(panesOf([terminal()])).toEqual([
      {
        terminal: "t1",
        name: "issue-1",
        cwd: "/repo/.claude/worktrees/issue-1",
        labels: PANE_LABELS,
        parent: "t0",
        launch: LAUNCH,
      },
    ]);
  });

  it("reads the pane's labels and launch from the terminal's own labels and argv", () => {
    panesOf([terminal()]);

    expect(labelsOf).toHaveBeenCalledExactlyOnceWith(LABELS);
    expect(launchOf).toHaveBeenCalledExactlyOnceWith(ARGV);
  });

  it("names no parent for a pane whose terminal has none", () => {
    const orphan: Terminal = {
      id: "t2",
      state: "live",
      labels: LABELS,
      cwd: "/repo/.claude/worktrees/issue-2",
      argv: ARGV,
    };

    const [pane] = panesOf([orphan]);

    expect(pane).not.toHaveProperty("parent");
  });

  it("skips a terminal that has finished, and reads no launch for it", () => {
    expect(panesOf([terminal({ state: "finished" })])).toEqual([]);
    expect(launchOf).not.toHaveBeenCalled();
  });

  it("skips a terminal with no session label", () => {
    expect(panesOf([terminal({ labels: {} })])).toEqual([]);
  });
});
