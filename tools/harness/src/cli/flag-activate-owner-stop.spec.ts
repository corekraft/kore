import { beforeEach, describe, expect, it, vi } from "vitest";
import { loopOwnerStopOn } from "../decision/index.js";
import type { Command } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { underOwnerStop } from "./flag-activate-owner-stop.js";
import { guarded, root } from "./flag-command-helpers.js";
import { ownerStopOf } from "./owner-stop-gate.js";
import { ownerLogin } from "./poll-helpers.js";

vi.mock("../decision/index.js", () => ({ loopOwnerStopOn: vi.fn() }));
vi.mock("../flag/index.js", () => ({ FlagError: class extends Error {} }));
vi.mock("./flag-command-helpers.js", () => ({
  guarded: vi.fn(),
  root: vi.fn(),
}));
vi.mock("./owner-stop-gate.js", () => ({ ownerStopOf: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  DEFAULT_REPO: "corekraft/kore",
  ownerLogin: vi.fn(),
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
  vi.mocked(root).mockResolvedValue("/repo");
  vi.mocked(loopOwnerStopOn).mockResolvedValue(true);
  vi.mocked(ownerLogin).mockResolvedValue("owner-login");
  vi.mocked(ownerStopOf).mockResolvedValue({ stopped: true, reason: REASON });
});

describe("flag activate under the owner's stop", () => {
  it("refuses a loop session, naming the hold, and never runs the activation", async () => {
    const { done, context } = run({ KORE_ROLE: "lead" });

    await expect(done()).rejects.toThrow(
      `Not turning ${FLAG} on, since a loop session may not activate a flag during the owner's stop. ${REASON}`,
    );
    expect(ownerStopOf).toHaveBeenCalledWith(
      context,
      "/repo",
      "corekraft/kore",
      "owner-login",
    );
    expect(inner).not.toHaveBeenCalled();
  });

  it("runs the activation for a loop session once no hold stands", async () => {
    vi.mocked(ownerStopOf).mockResolvedValue({ stopped: false });
    const { done, context } = run({ KORE_ROLE: "lead" });

    expect(await done()).toBe(0);
    expect(inner).toHaveBeenCalledWith(context);
  });

  it("does not read the hold for a run that is no loop session", async () => {
    const { done } = run({});

    expect(await done()).toBe(0);
    expect(ownerStopOf).not.toHaveBeenCalled();
    expect(inner).toHaveBeenCalled();
  });

  it("reads nothing from GitHub, not even the owner's login, while loop-owner-stop is off", async () => {
    vi.mocked(loopOwnerStopOn).mockResolvedValue(false);
    const { done } = run({ KORE_ROLE: "lead" });

    expect(await done()).toBe(0);
    expect(ownerLogin).not.toHaveBeenCalled();
    expect(ownerStopOf).not.toHaveBeenCalled();
    expect(inner).toHaveBeenCalled();
  });

  it.each([
    [
      "the hold cannot be read",
      () => vi.mocked(ownerStopOf).mockResolvedValue({ error: "unreadable" }),
    ],
    [
      "the owner's login cannot be read",
      () => vi.mocked(ownerLogin).mockResolvedValue({ error: "unreadable" }),
    ],
  ])("refuses a loop session when %s", async (_name, arrange) => {
    arrange();
    const { done } = run({ KORE_ROLE: "lead" });

    await expect(done()).rejects.toThrow("unreadable");
    expect(inner).not.toHaveBeenCalled();
  });
});
