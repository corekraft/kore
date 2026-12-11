import { describe, expect, it, vi } from "vitest";
import { stopPanes } from "./panes-core.js";
import {
  agentPane,
  clock,
  fakeTerminals,
  memoryStore,
} from "./panes-support.js";

const BRIEF = "Work the ticket and keep the lead's notes out of the record";
const PATH = "/repo/.kore/brief/issue-1.md";
const SHAPE = [
  "node",
  "harness.mjs",
  "session",
  "exec",
  "--role",
  "issue",
  "--model",
  "claude-sonnet-5-5",
  "--effort",
  "high",
  "--name",
  "issue-1",
];
const POINTER = `Your brief is longer than one command line can carry, so it is in ${PATH}. Read that file in full and do the work it describes.`;

describe("stopPanes records a pane that passed its brief inline, by the brief file", () => {
  it("writes the brief under the pane name and records the argv that reads that file", async () => {
    const terminals = fakeTerminals([
      agentPane("t1", "issue-1", [...SHAPE, BRIEF]),
    ]);
    const memory = memoryStore();
    const writeBrief = vi.fn(() => Promise.resolve(PATH));

    await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      writeBrief,
    });

    expect(writeBrief).toHaveBeenCalledExactlyOnceWith("issue-1", BRIEF);
    expect(memory.writes.at(-1)?.panes).toEqual([
      expect.objectContaining({
        name: "issue-1",
        launch: { argv: [...SHAPE, POINTER] },
      }),
    ]);
  });

  it("keeps the brief text out of the stop record and out of the outcome", async () => {
    const terminals = fakeTerminals([
      agentPane("t1", "issue-1", [...SHAPE, BRIEF]),
    ]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      writeBrief: () => Promise.resolve(PATH),
    });

    expect(JSON.stringify(memory.writes)).not.toContain(BRIEF);
    expect(JSON.stringify(outcome)).not.toContain(BRIEF);
  });
});

describe("stopPanes writes a brief file only for a pane it stops", () => {
  it("writes no brief file while the stop is refused for want of consent", async () => {
    const terminals = fakeTerminals([
      agentPane("t1", "issue-1", [...SHAPE, BRIEF]),
    ]);
    const memory = memoryStore();
    const writeBrief = vi.fn(() => Promise.resolve(PATH));

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: false,
      window: false,
      writeBrief,
    });

    expect(outcome).toEqual({ refused: expect.any(String) });
    expect(writeBrief).not.toHaveBeenCalled();
    expect(terminals.killed).toEqual([]);
  });

  it("still stops a pane whose brief cannot be written, and names it as manual", async () => {
    const terminals = fakeTerminals([
      agentPane("t1", "issue-1", [...SHAPE, BRIEF]),
    ]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      writeBrief: () => Promise.reject(new Error("ENOSPC: no space left")),
    });

    expect(terminals.killed).toEqual(["t1"]);
    expect(outcome).toEqual({
      stopped: [
        expect.objectContaining({
          name: "issue-1",
          launch: { manual: expect.stringContaining("ENOSPC") },
        }),
      ],
      kept: [],
    });
  });
});
