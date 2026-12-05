import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import type { CliDeps } from "../runtime/index.js";
import { auditRules, auditWindow } from "./retro-audit.js";
import {
  readInventory,
  GuardrailError,
  auditRuleNames,
} from "../guardrail/index.js";
import { ghPrReader } from "./retro-audit-window.js";
import { ledgerEvents } from "./retro-ledger.js";

vi.mock("./retro-ledger.js", () => ({ ledgerEvents: vi.fn() }));
vi.mock("../guardrail/index.js", () => ({
  auditRuleNames: vi.fn(),
  GuardrailError: class extends Error {},
  readInventory: vi.fn(),
}));

const WARN = "2026-01-02T10:00:00.000Z";

const warning = (pr: number): LedgerEvent =>
  ({
    kind: "guard.audit",
    label: "judge-charter-review",
    id: `judge.audit:${pr}:abc1234:judge-charter-review`,
    occurredAt: WARN,
  }) as LedgerEvent;

function depsWith(run: ReturnType<typeof vi.fn>, stderr = vi.fn()) {
  return {
    runner: { run },
    stderr,
  } as unknown as CliDeps & { stderr: typeof stderr };
}

const MERGED_JSON = JSON.stringify({
  state: "MERGED",
  mergedAt: "2026-01-03T00:00:00.000Z",
  headRefOid: "abc1234",
});

beforeEach(() => {
  vi.mocked(ledgerEvents).mockResolvedValue([]);
});

describe("ghPrReader reads a pull request's merge state through gh", () => {
  it("returns the state, merge time and head the gh view printed", async () => {
    const run = vi
      .fn()
      .mockResolvedValue({ code: 0, stdout: MERGED_JSON, stderr: "" });
    const note = vi.fn();

    const state = await ghPrReader(
      depsWith(run).runner as never,
      "/repo",
      note,
    )(42);

    expect(state).toEqual({
      state: "MERGED",
      mergedAt: "2026-01-03T00:00:00.000Z",
      headRefOid: "abc1234",
    });
    expect(note).not.toHaveBeenCalled();
  });

  it("names the PR and the gh error, and returns no state, when the read fails", async () => {
    const run = vi
      .fn()
      .mockResolvedValue({ code: 1, stdout: "", stderr: "HTTP 401" });
    const note = vi.fn();

    const state = await ghPrReader(
      depsWith(run).runner as never,
      "/repo",
      note,
    )(42);

    expect(state).toBeUndefined();
    expect(note).toHaveBeenCalledWith(expect.stringContaining("gh pr view 42"));
    expect(note).toHaveBeenCalledWith(expect.stringContaining("HTTP 401"));
  });

  it("returns no state, and says the output was unreadable, when gh printed no JSON", async () => {
    const run = vi
      .fn()
      .mockResolvedValue({ code: 0, stdout: "not json", stderr: "" });
    const note = vi.fn();

    const state = await ghPrReader(
      depsWith(run).runner as never,
      "/repo",
      note,
    )(42);

    expect(state).toBeUndefined();
    expect(note).toHaveBeenCalledWith(
      expect.stringContaining("unreadable output"),
    );
  });
});

describe("auditWindow counts a warning whose GitHub read failed as unresolved, and says so", () => {
  it("reports the failed read on stderr and the warning as unresolved, never heeded", async () => {
    vi.mocked(ledgerEvents).mockResolvedValue([warning(42)]);
    const run = vi
      .fn()
      .mockResolvedValue({ code: 1, stdout: "", stderr: "rate limit" });
    const stderr = vi.fn();

    const figures = await auditWindow(
      depsWith(run, stderr),
      "/repo",
      undefined,
    );

    const row = figures.find((f) => f.rule === "judge-charter-review");
    expect(row).toMatchObject({ warnings: 1, heeded: 0, unresolved: 1 });
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("gh pr view 42"),
    );
  });

  it("reads no pull request, and prints nothing, when the window holds no judge warning", async () => {
    const run = vi.fn();
    const stderr = vi.fn();

    await auditWindow(depsWith(run, stderr), "/repo", undefined);

    expect(run).not.toHaveBeenCalled();
    expect(stderr).not.toHaveBeenCalled();
  });
});

describe("auditRules reads the audit-mode rules from the guardrail inventory", () => {
  it("lists the audit-mode rules the inventory names", async () => {
    vi.mocked(auditRuleNames).mockReturnValue(["bare-glob"]);
    const deps = { fs: { readFile: vi.fn() } } as unknown as CliDeps;

    expect(await auditRules(deps, "/repo")).toEqual(["bare-glob"]);
  });

  it("reads the inventory through the host's file system", async () => {
    const readFile = vi.fn(() => Promise.resolve(""));
    const deps = { fs: { readFile } } as unknown as CliDeps;
    await auditRules(deps, "/repo");
    const reader = vi.mocked(readInventory).mock.calls[0]?.[0];
    await reader?.("/repo/.claude/guardrails.json");
    expect(readFile).toHaveBeenCalledWith("/repo/.claude/guardrails.json");
  });

  it("turns a guardrail inventory error into a command error with its fix", async () => {
    vi.mocked(readInventory).mockRejectedValue(
      new GuardrailError("fix the inventory"),
    );
    const deps = { fs: { readFile: vi.fn() } } as unknown as CliDeps;

    await expect(auditRules(deps, "/repo")).rejects.toThrow(
      "fix the inventory",
    );
  });

  it("rethrows an inventory fault that is not a guardrail error", async () => {
    vi.mocked(readInventory).mockRejectedValue(new Error("boom"));
    const deps = { fs: { readFile: vi.fn() } } as unknown as CliDeps;

    await expect(auditRules(deps, "/repo")).rejects.toThrow("boom");
  });
});
