import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GuardrailError,
  auditRuleNames,
  readInventory,
} from "../guardrail/index.js";
import type { CliDeps } from "../runtime/index.js";
import { auditRules, auditWindow } from "./retro-audit.js";
import { ghPrReader, windowFigures } from "./retro-audit-window.js";
import { ledgerEvents } from "./retro-ledger.js";
import { windowStart } from "./retro-marker.js";

vi.mock("./retro-ledger.js", () => ({ ledgerEvents: vi.fn() }));
vi.mock("./retro-marker.js", () => ({ windowStart: vi.fn() }));
vi.mock("./retro-audit-window.js", () => ({
  ghPrReader: vi.fn(),
  windowFigures: vi.fn(),
}));
vi.mock("../guardrail/index.js", () => ({
  auditRuleNames: vi.fn(),
  GuardrailError: class extends Error {},
  readInventory: vi.fn(),
}));

const EVENT = { kind: "guard.audit", id: "judge.audit:42:abc:x" };
const ROWS = [
  {
    rule: "factory-budget",
    warnings: 1,
    heeded: 1,
    overridden: 0,
    unresolved: 0,
  },
];
const RUNNER = { run: vi.fn() };

function depsWith(stderr = vi.fn()) {
  return {
    runner: RUNNER,
    stderr,
    fs: { readFile: vi.fn() },
    clock: { now: () => new Date("2026-02-01T00:00:00.000Z") },
  } as unknown as CliDeps;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ledgerEvents).mockResolvedValue([EVENT] as never);
  vi.mocked(windowStart).mockReturnValue(123);
  vi.mocked(windowFigures).mockResolvedValue(ROWS);
  vi.mocked(ghPrReader).mockReturnValue(vi.fn());
});

describe("auditWindow computes the audit window's figures from the ledger", () => {
  it("counts the ledger's events from the window's start", async () => {
    await auditWindow(depsWith(), "/repo", "2026-11-01");

    expect(windowStart).toHaveBeenCalledWith("2026-11-01");
    expect(windowFigures).toHaveBeenCalledWith(
      [EVENT],
      123,
      expect.any(Function),
      {
        readFollowUps: expect.any(Function) as unknown,
        now: Date.parse("2026-02-01T00:00:00.000Z"),
      },
    );
  });

  it("counts no events when the ledger is not there", async () => {
    vi.mocked(ledgerEvents).mockResolvedValue(undefined);

    await auditWindow(depsWith(), "/repo", undefined);

    expect(windowFigures).toHaveBeenCalledWith(
      [],
      123,
      expect.any(Function),
      expect.any(Object),
    );
  });

  it("returns the figures the window computed", async () => {
    expect(await auditWindow(depsWith(), "/repo", undefined)).toEqual(ROWS);
  });

  it("reads GitHub with the harness runner in the repository root, and sends its notes to stderr", async () => {
    const stderr = vi.fn();

    await auditWindow(depsWith(stderr), "/repo", undefined);

    expect(ghPrReader).toHaveBeenCalledWith(
      RUNNER,
      "/repo",
      expect.any(Function),
    );
    const note = vi.mocked(ghPrReader).mock.calls[0]?.[2];
    note?.("gh pr view 42 failed");
    expect(stderr).toHaveBeenCalledWith("gh pr view 42 failed\n");
  });
});

describe("auditRules reads the audit-mode rules from the guardrail inventory", () => {
  it("lists the audit-mode rules the inventory names", async () => {
    vi.mocked(auditRuleNames).mockReturnValue(["bare-glob"]);

    expect(await auditRules(depsWith(), "/repo")).toEqual(["bare-glob"]);
  });

  it("reads the inventory through the host's file system", async () => {
    const readFile = vi.fn();
    const deps = { ...depsWith(), fs: { readFile } } as unknown as CliDeps;
    await auditRules(deps, "/repo");
    const reader = vi.mocked(readInventory).mock.calls[0]?.[0];
    await reader?.("/repo/.claude/guardrails.json");
    expect(readFile).toHaveBeenCalledWith("/repo/.claude/guardrails.json");
  });

  it("turns a guardrail inventory error into a command error with its fix", async () => {
    vi.mocked(readInventory).mockRejectedValue(
      new GuardrailError("fix the inventory"),
    );

    await expect(auditRules(depsWith(), "/repo")).rejects.toThrow(
      "fix the inventory",
    );
  });

  it("rethrows an inventory fault that is not a guardrail error", async () => {
    vi.mocked(readInventory).mockRejectedValue(new Error("boom"));

    await expect(auditRules(depsWith(), "/repo")).rejects.toThrow("boom");
  });
});
