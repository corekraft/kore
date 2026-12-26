import { describe, expect, it, vi } from "vitest";
import { activate } from "./guardrail-activate-commands.js";
import { guardrailLedgerCommands } from "./guardrail-request-commands.js";

vi.mock("../guardrail/index.js", () => ({
  GuardrailError: class GuardrailError extends Error {},
  GuardrailRequest: vi.fn(),
  INVENTORY_PATH: ".claude/guardrails.yaml",
  guardrailCommands: { deny: { summary: "deny" } },
  pendingRequests: vi.fn(),
  readInventory: vi.fn(),
  statusWith: () => ({ summary: "status" }),
}));
vi.mock("../idea/index.js", () => ({
  IdeaRepository: vi.fn(),
  IdeaError: class IdeaError extends Error {},
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class JudgeError extends Error {},
}));
vi.mock("./guardrail-activate-commands.js", () => ({
  activate: { summary: "activate" },
}));
vi.mock("./judge-evidence.js", () => ({
  recordEvidence: vi.fn(),
  withEvidence: vi.fn(),
}));
vi.mock("./judge-self-change.js", () => ({ guardSelfChange: vi.fn() }));
vi.mock("./judge-shared.js");
vi.mock("./ledger-commands.js");

describe("the guardrail command table", () => {
  it("routes activate to its own command, beside deny, request and status", () => {
    expect(Object.keys(guardrailLedgerCommands).sort()).toEqual([
      "activate",
      "deny",
      "request",
      "status",
    ]);
    expect(guardrailLedgerCommands["activate"]).toBe(activate);
  });
});
