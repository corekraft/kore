// A kore/evidence status posted by hand, in audit mode (#2211, ADR 0195). The hook runs in process with the
// committed guardrail inventory: each refused shape warns under evidence-status and still runs, and each
// allowed shape passes with no evidence-status warning.
import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import {
  EVIDENCE_STATUS_ALLOWED,
  EVIDENCE_STATUS_AUDIT,
} from "../../src/hook/index.js";
import { INVENTORY_PATH } from "../../src/guardrail/index.js";
import {
  committedInventoryText,
  testHarness,
} from "../../src/testing/index.js";

const ROOT = "/repo";

/** The hook guard for one Bash command, in the given role or the person's own session. */
async function guard(command: string, role: string | undefined) {
  const h = testHarness({
    env: { CLAUDE_PROJECT_DIR: ROOT, KORE_ROOT: ROOT },
    files: { [`${ROOT}/${INVENTORY_PATH}`]: committedInventoryText },
  });
  h.deps.stdin = () =>
    Promise.resolve(
      JSON.stringify({
        session_id: "s1",
        cwd: ROOT,
        tool_name: "Bash",
        tool_input: { command },
        ...(role === undefined ? {} : { agent_type: role }),
      }),
    );
  const code = await run(["hook", "guard"], h.deps);
  return { code, out: h.out(), err: h.err() };
}

const named = (c: { role?: string; input: string }) =>
  `${c.role ?? "no role"}: ${c.input}`;

describe("a kore/evidence status posted by hand, in audit mode", () => {
  it.each(EVIDENCE_STATUS_AUDIT.map((c) => [named(c), c]))(
    "warns, and does not block, on %s",
    async (_name, c) => {
      const result = await guard(c.input, c.role);

      expect(result.code, result.err).toBe(0);
      expect(result.out).toContain("[guard:evidence-status]");
      expect(result.out).toContain("harness pr evidence <pr> --run");
    },
  );
});

describe("harness pr evidence and other statuses pass with no evidence-status warning", () => {
  it.each(EVIDENCE_STATUS_ALLOWED.map((c) => [named(c), c]))(
    "allows %s",
    async (_name, c) => {
      const result = await guard(c.input, c.role);

      expect(result.code, result.err).toBe(0);
      expect(result.out).not.toContain("evidence-status");
      expect(result.err).not.toContain("evidence-status");
    },
  );
});
