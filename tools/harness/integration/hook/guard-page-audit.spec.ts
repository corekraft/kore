import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { PAGE_AUDIT } from "../../src/hook/index.js";
import { INVENTORY_PATH } from "../../src/guardrail/index.js";
import {
  committedInventoryText,
  ledgerEvents,
  testHarness,
} from "../../src/testing/index.js";

const ROOT = "/repo";

async function guardAs(
  agentType: string,
  tool: string,
  input: Record<string, unknown>,
) {
  const h = testHarness({
    env: { CLAUDE_PROJECT_DIR: ROOT, KORE_ROOT: ROOT },
    files: { [`${ROOT}/${INVENTORY_PATH}`]: committedInventoryText },
  });
  h.deps.stdin = () =>
    Promise.resolve(
      JSON.stringify({
        session_id: "s1",
        cwd: ROOT,
        agent_type: agentType,
        tool_name: tool,
        tool_input: input,
      }),
    );
  const code = await run(["hook", "guard"], h.deps);
  return {
    code,
    out: h.out(),
    err: h.err(),
    events: ledgerEvents(h.files),
  };
}

function inputOf(c: { tool: string; input: string }): Record<string, unknown> {
  if (c.tool === "Bash") {
    return { command: c.input };
  }
  if (c.tool === "Read") {
    return { file_path: c.input };
  }
  return { file_path: c.input, content: "x", old_string: "a", new_string: "b" };
}

describe("the decision-page role's bound calls warn, and the call runs", () => {
  it.each(PAGE_AUDIT.map((c) => [`${c.tool} ${c.input}`, c]))(
    "warns on %s with the rule name, exits 0, and records a guard.audit with its session",
    async (_name, c) => {
      const result = await guardAs("decision-page", c.tool, inputOf(c));

      expect(result.code, result.err).toBe(0);
      expect(result.err).toBe("");
      expect(result.out).toContain(`[guard:${c.rule}]`);
      expect(result.events.map((e) => e["kind"])).not.toContain("guard.block");
      expect(
        result.events
          .filter((e) => e["kind"] === "guard.audit")
          .map((e) => [e["label"], e["session"]]),
      ).toContainEqual([c.rule, "s1"]);
    },
  );

  it("warns, and does not block, on a push to main from the decision-page role under role-no-merge", async () => {
    const result = await guardAs("decision-page", "Bash", {
      command: "git push origin main",
    });

    expect(result.code).toBe(0);
    expect(result.out).toContain("[guard:role-no-merge]");
  });
});

describe("a common rule that blocks still blocks the decision-page role", () => {
  it("blocks a push to main, with a no-verify commit in the same call, because the common no-verify rule blocks it", async () => {
    const result = await guardAs("decision-page", "Bash", {
      command: "git push origin main && git commit --no-verify -m page",
    });

    expect(result.code).toBe(2);
    expect(result.err).toContain("[guard:no-verify]");
    expect(result.err).not.toContain("[guard:role-no-merge]");
  });
});

describe("the writer and the judge stay blocked on the same calls", () => {
  it.each(["writer", "judge"])(
    "blocks a push to main from the %s under role-no-merge",
    async (role) => {
      const result = await guardAs(role, "Bash", {
        command: "git push origin main",
      });

      expect(result.code).toBe(2);
      expect(result.err).toContain("[guard:role-no-merge]");
    },
  );

  it.each(["writer", "judge"])(
    "blocks a merge from the %s under role-no-merge",
    async (role) => {
      const result = await guardAs(role, "Bash", {
        command: "gh pr merge 1 --squash",
      });

      expect(result.code).toBe(2);
      expect(result.err).toContain("[guard:role-no-merge]");
    },
  );
});
