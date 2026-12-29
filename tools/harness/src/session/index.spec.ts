import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { resolveTier } from "./agent-definition.js";
import { check, checkHelp } from "./check.js";
import { resolveTier as exported, sessionCommands } from "./index.js";
import { prune } from "./prune.js";
import { pruneHelp } from "./prune-help.js";
import { report, reportHelp } from "./report.js";
import { send, sendHelp } from "./send.js";
import { spawnHc } from "./spawn-hc.js";
import { spawnHelp } from "./spawn-help.js";
import { tier, tierHelp } from "./tier.js";
import { wait, waitHelp } from "./wait.js";

vi.mock("./agent-definition.js", () => ({ resolveTier: vi.fn() }));
vi.mock("./check.js", () => ({
  check: vi.fn(),
  checkHelp: { purpose: "check help" },
}));
vi.mock("./prune.js", () => ({ prune: vi.fn() }));
vi.mock("./prune-help.js", () => ({ pruneHelp: { purpose: "prune help" } }));
vi.mock("./report.js", () => ({
  report: vi.fn(),
  reportHelp: { purpose: "report help" },
}));
vi.mock("./send.js", () => ({
  send: vi.fn(),
  sendHelp: { purpose: "send help" },
}));
vi.mock("./spawn-hc.js", () => ({ spawnHc: vi.fn() }));
vi.mock("./spawn-help.js", () => ({ spawnHelp: { purpose: "spawn help" } }));
vi.mock("./tier.js", () => ({
  tier: vi.fn(),
  tierHelp: { purpose: "tier help" },
}));
vi.mock("./wait.js", () => ({
  wait: vi.fn(),
  waitHelp: { purpose: "wait help" },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const shareOf = vi.fn();
const session = sessionCommands(shareOf);

describe("the session domain's command set", () => {
  it("exposes spawn, wait, report, send, check, prune, tier and exec, and no other command", () => {
    expect(Object.keys(session).sort()).toEqual([
      "check",
      "exec",
      "prune",
      "report",
      "send",
      "spawn",
      "tier",
      "wait",
    ]);
  });

  it("re-exports resolveTier as the unit's own function, not a copy", () => {
    expect(exported).toBe(resolveTier);
  });

  it("runs spawn through spawnHc, with the share it was built with", async () => {
    const context = {} as CommandContext;
    vi.mocked(spawnHc).mockResolvedValue(7);
    expect(await session["spawn"]?.run(context)).toBe(7);
    expect(spawnHc).toHaveBeenCalledWith(context, shareOf);
  });

  it.each([
    ["wait", wait],
    ["report", report],
    ["send", send],
    ["check", check],
    ["prune", prune],
    ["tier", tier],
  ] as const)("runs %s through its own module", async (name, module) => {
    const context = {} as CommandContext;
    vi.mocked(module).mockResolvedValue(7);
    expect(await session[name]?.run(context)).toBe(7);
    expect(module).toHaveBeenCalledWith(context);
  });

  it.each([
    ["spawn", spawnHelp],
    ["wait", waitHelp],
    ["report", reportHelp],
    ["send", sendHelp],
    ["check", checkHelp],
    ["prune", pruneHelp],
    ["tier", tierHelp],
  ] as const)("takes %s's help record from its own module", (name, help) => {
    expect(session[name]?.help).toBe(help);
  });

  it("declares prune with its flags, apply and require-check, and one optional operand, the worktree name to limit it to", () => {
    expect(session["prune"]?.options).toStrictEqual({
      apply: "boolean",
      "require-check": "boolean",
    });
    expect(session["prune"]?.operand).toBe("name");
  });
});

describe("the session domain's operands and flags", () => {
  it("declares spawn's flags, which its --no-wait pattern and its idea flags rely on", () => {
    expect(session["spawn"]?.options).toEqual({
      role: "string",
      model: "string",
      effort: "string",
      name: "string",
      brief: "string",
      "brief-file": "string",
      "no-wait": "boolean",
      worktree: "boolean",
      branch: "string",
      idea: "string",
      "no-idea": "string",
      pr: "string",
      reason: "string",
      timeout: "string",
      group: "string",
    });
  });

  it.each([
    ["wait", "name", { timeout: "string" }],
    ["send", "name", { message: "string" }],
    [
      "report",
      undefined,
      { outcome: "string", summary: "string", file: "string", plan: "string" },
    ],
    ["tier", "role", undefined],
  ])("takes the operand and flags %s declares", (name, operand, options) => {
    expect(session[name]?.operand).toBe(operand);
    expect(session[name]?.options).toEqual(options);
  });

  it("gives every command a one-line summary", () => {
    for (const command of Object.values(session)) {
      expect(command.summary).not.toBe("");
      expect(command.summary).not.toContain("\n");
    }
  });
});
