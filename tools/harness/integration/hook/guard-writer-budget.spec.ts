// The writer token budget (idea 0088) as the host runs the guard: the real rules, the real budget,
// the real transcript reader and the real overlay reader, over the in-memory file system and fake
// runner the guard's hook tests use. The budget's own rules are proved in
// src/hook/writer-budget.spec.ts; this file proves the guard hands them through to exit 2 in
// enforce, and to a recorded warning with exit 0 in audit (the committed mode, AGENTS.md).
import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { INVENTORY_PATH } from "../../src/guardrail/index.js";
import {
  committedInventoryText,
  inventoryWith,
  ledgerEvents,
  testHarness,
} from "../../src/testing/index.js";

const HANDOFF_TOKENS = 80_000;
const FLAG = "writer-token-budget";
const OVERLAY = "/repo/infra/environments/local/environment.yaml";
const TRANSCRIPT = "/t/s1.jsonl";
/** The committed inventory with the budget's rule moved to enforce. */
const ENFORCE = inventoryWith({ [FLAG]: "enforce" });

/** One assistant turn whose usage counts `tokens` (input, output and cache creation). */
const transcript = (tokens: number) =>
  `${JSON.stringify({ type: "assistant", message: { id: "m1", usage: { input_tokens: tokens } } })}\n`;

/** The guard as a writer's host runs it, at a session with `tokens` counted and the local flag set. */
async function guardWriter(
  command: string,
  tokens: number,
  flag = true,
  inventory = committedInventoryText,
) {
  const h = testHarness({
    env: { CLAUDE_PROJECT_DIR: "/repo", KORE_ROOT: "/repo" },
    files: {
      [`/repo/${INVENTORY_PATH}`]: inventory,
      [OVERLAY]: JSON.stringify({ features: { [FLAG]: flag } }),
      [TRANSCRIPT]: transcript(tokens),
    },
  });
  h.deps.stdin = () =>
    Promise.resolve(
      JSON.stringify({
        session_id: "s1",
        transcript_path: TRANSCRIPT,
        agent_type: "writer",
        tool_name: "Bash",
        tool_input: { command },
      }),
    );
  const code = await run(["hook", "guard"], h.deps);
  return { code, out: h.out(), err: h.err(), events: ledgerEvents(h.files) };
}

describe("hook guard: the writer token budget in enforce", () => {
  it("stops a writer past the handoff point with exit 2, names the budget, and records the block", async () => {
    const result = await guardWriter("npm test", HANDOFF_TOKENS, true, ENFORCE);

    expect(result.code).toBe(2);
    expect(result.err).toMatch(
      /^\[guard:writer-token-budget\] This writer has reached the handoff point of 80,000 cumulative tokens; the limit is 100,000\. Stop the work now\./,
    );
    expect(result.out).toBe("");
    expect(
      result.events
        .filter((e) => e["kind"] !== "guard.block")
        .map((e) => [e["kind"], e["outcome"]]),
    ).toEqual([
      ["tool.start", undefined],
      ["tool.end", "failure"],
    ]);
    expect(
      result.events
        .filter((e) => e["kind"] === "guard.block")
        .map((e) => [e["label"], e["session"]]),
    ).toEqual([["writer-token-budget", "s1"]]);
  });

  it.each([
    "git status",
    "git push -u origin issue-1988-budget",
    "node skills/bin/harness.mjs session report --outcome blocked --file .kore/report/handoff.md",
  ])(
    "lets a writer past the handoff point run its handoff command: %s",
    async (command) => {
      const result = await guardWriter(command, HANDOFF_TOKENS, true, ENFORCE);

      expect(result.code).toBe(0);
      expect(result.err).toBe("");
      expect(result.events.map((e) => e["kind"])).not.toContain("guard.block");
    },
  );

  it("lets a writer one token under the handoff point keep working", async () => {
    const result = await guardWriter(
      "npm test",
      HANDOFF_TOKENS - 1,
      true,
      ENFORCE,
    );

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
  });

  it("lets a writer past the handoff point work on while the local overlay leaves the flag off", async () => {
    const result = await guardWriter(
      "npm test",
      HANDOFF_TOKENS,
      false,
      ENFORCE,
    );

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    expect(result.events.map((e) => e["kind"])).not.toContain("guard.block");
  });
});

describe("hook guard: the writer token budget in audit, the committed mode", () => {
  it("warns a writer past the handoff point, exits 0 so the call runs, and records the audit, not a block", async () => {
    const result = await guardWriter("npm test", HANDOFF_TOKENS);

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
    expect(result.out).toContain(
      "[guard:writer-token-budget] This writer has reached the handoff point of 80,000 cumulative tokens",
    );
    expect(result.events.map((e) => e["kind"])).not.toContain("guard.block");
    expect(
      result.events
        .filter((e) => e["kind"] === "guard.audit")
        .map((e) => [e["label"], e["session"]]),
    ).toEqual([["writer-token-budget", "s1"]]);
  });
});
