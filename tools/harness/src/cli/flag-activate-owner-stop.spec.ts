import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Command } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { underOwnerStop } from "./flag-activate-owner-stop.js";
import { guarded } from "./flag-command-helpers.js";
import { stopReasonOf } from "./owner-stop-gate.js";

vi.mock("../flag/index.js", () => ({ FlagError: class extends Error {} }));
vi.mock("./flag-command-helpers.js", () => ({
  guarded: vi.fn(),
}));
vi.mock("./owner-stop-gate.js", () => ({
  stopReasonOf: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const REASON = "The owner's hold all on #1923 stands.";
const inner = vi.fn<Command["run"]>();
const command = { summary: "activate", run: inner } as unknown as Command;

function run(env: Record<string, string>) {
  const context = { ...contextWith({ env, fs: {} }), operand: FLAG };
  return { context, done: () => underOwnerStop(command).run(context) };
}

beforeEach(() => {
  vi.resetAllMocks();
  inner.mockResolvedValue(0);
  vi.mocked(guarded).mockImplementation((_context, action) => action());
  vi.mocked(stopReasonOf).mockResolvedValue(REASON);
});

describe("flag activate under the owner's stop", () => {
  it("refuses a loop session, naming the hold, and never runs the activation", async () => {
    const { done, context } = run({ KORE_ROLE: "lead" });

    await expect(done()).rejects.toThrow(
      `Not turning ${FLAG} on, since a loop session may not activate a flag during the owner's stop. ${REASON}`,
    );
    expect(stopReasonOf).toHaveBeenCalledWith(context);
    expect(inner).not.toHaveBeenCalled();
  });

  it("runs the activation for a loop session once no hold stands", async () => {
    vi.mocked(stopReasonOf).mockResolvedValue(undefined);
    const { done, context } = run({ KORE_ROLE: "lead" });

    expect(await done()).toBe(0);
    expect(inner).toHaveBeenCalledWith(context);
  });

  it("does not read the hold for a run that is no loop session", async () => {
    const { done } = run({});

    expect(await done()).toBe(0);
    expect(stopReasonOf).not.toHaveBeenCalled();
    expect(inner).toHaveBeenCalled();
  });

  it("refuses a loop session when the stop cannot be read", async () => {
    vi.mocked(stopReasonOf).mockRejectedValue(new Error("unreadable"));
    const { done } = run({ KORE_ROLE: "lead" });

    await expect(done()).rejects.toThrow("unreadable");
    expect(inner).not.toHaveBeenCalled();
  });
});
