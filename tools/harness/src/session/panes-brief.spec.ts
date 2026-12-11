import { describe, expect, it, vi } from "vitest";
import type { InlineBrief } from "./panes-exec-argv.js";
import { keepBrief } from "./panes-brief.js";
import type { PaneRef } from "./panes-record.js";

const BRIEF = "Work the ticket and keep the lead's notes out of the record";
const PATH = "/repo/.kore/brief/issue-1.md";
const SHAPE = [
  "node",
  "/repo/skills/bin/harness.mjs",
  "session",
  "exec",
  "--role",
  "issue",
  "--name",
  "issue-1",
];
const INLINE: InlineBrief = {
  name: "issue-1",
  brief: BRIEF,
  argv: [...SHAPE, BRIEF],
};
const POINTER = `Your brief is longer than one command line can carry, so it is in ${PATH}. Read that file in full and do the work it describes.`;

const pane: PaneRef = {
  terminal: "t1",
  name: "issue-1",
  cwd: "/repo/.claude/worktrees/issue-1",
  labels: { "kore-session": "issue-1" },
  parent: "t0",
  launch: { manual: "not the known session exec shape" },
};

describe("keepBrief records an inline brief by its file, so restart can start the pane again", () => {
  it("writes the brief under the pane name, then records the argv with that file's pointer", async () => {
    const writeBrief = vi.fn(() => Promise.resolve(PATH));

    const kept = await keepBrief(pane, INLINE, writeBrief);

    expect(writeBrief).toHaveBeenCalledExactlyOnceWith("issue-1", BRIEF);
    expect(kept.launch).toEqual({ argv: [...SHAPE, POINTER] });
  });

  it("keeps the pane's terminal, name, folder, labels and parent", async () => {
    const kept = await keepBrief(pane, INLINE, () => Promise.resolve(PATH));

    expect(kept).toEqual({ ...pane, launch: { argv: [...SHAPE, POINTER] } });
  });

  it("returns a pane that holds no brief text, so the record never carries it", async () => {
    const kept = await keepBrief(pane, INLINE, () => Promise.resolve(PATH));

    expect(JSON.stringify(kept)).not.toContain(BRIEF);
  });

  it("names the pane and the cause, and records no argv, when the brief cannot be written", async () => {
    const kept = await keepBrief(pane, INLINE, () =>
      Promise.reject(new Error("EACCES: permission denied")),
    );

    expect(kept.launch).toEqual({
      manual: expect.stringContaining("EACCES: permission denied"),
    });
    expect(kept.launch).not.toHaveProperty("argv");
  });
});
