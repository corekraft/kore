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

const PAGE_RECORD = JSON.stringify({
  name: "hc-page",
  paneId: "",
  backend: "hc",
  terminal: "t8",
  model: "claude-sonnet-5-5",
  role: "decision-page",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
});
const LIVE_PAGE = JSON.stringify({
  id: "t8",
  name: "hc-page",
  parent: "t3",
  state: "live",
  status: "working",
  labels: { "kore-session": "hc-page", role: "decision-page" },
  cwd: ROOT,
});

async function guardInPageTerminal(command: string) {
  const h = testHarness({
    env: { CLAUDE_PROJECT_DIR: ROOT, KORE_ROOT: ROOT, HC_TERMINAL_ID: "t8" },
    files: {
      [`${ROOT}/${INVENTORY_PATH}`]: committedInventoryText,
      [`${ROOT}/.kore/state/sessions`]: "",
      [`${ROOT}/.kore/state/sessions/hc-page.json`]: PAGE_RECORD,
    },
    responses: [
      {
        match: (cmd: string, args: readonly string[]) =>
          cmd === "hc" && args[0] === "get",
        result: { stdout: LIVE_PAGE },
      },
    ],
  });
  h.deps.stdin = () =>
    Promise.resolve(
      JSON.stringify({
        session_id: "s1",
        cwd: ROOT,
        agent_type: "decision-page",
        tool_name: "Bash",
        tool_input: { command },
      }),
    );
  const code = await run(["hook", "guard"], h.deps);
  return { code, out: h.out(), err: h.err(), events: ledgerEvents(h.files) };
}

const auditLabels = (events: readonly Record<string, unknown>[]) =>
  events
    .filter((e) => e["kind"] === "guard.audit")
    .map((e) => [e["label"], e["session"]]);

describe("the decision-page role records every rule a call trips", () => {
  it("records role-no-merge, role-hc-raw and bare-agent-start-hc for a push to main that also starts claude through hc run", async () => {
    const result = await guardInPageTerminal(
      "git push origin main && hc run --bg -- claude",
    );

    expect(result.code, result.err).toBe(0);
    expect(auditLabels(result.events)).toEqual(
      expect.arrayContaining([
        ["role-no-merge", "s1"],
        ["role-hc-raw", "s1"],
        ["bare-agent-start-hc", "s1"],
      ]),
    );
  });

  it("records secret-path and role-no-merge for a host secret read that also merges", async () => {
    const result = await guardAs("decision-page", "Bash", {
      command: "cat ~/.ssh/id_rsa && gh pr merge 1",
    });

    expect(result.code, result.err).toBe(0);
    expect(auditLabels(result.events)).toEqual(
      expect.arrayContaining([
        ["secret-path", "s1"],
        ["role-no-merge", "s1"],
      ]),
    );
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

describe("a decision-page heavy run keeps the outer warning beside the inner one", () => {
  it("warns with both rule names and records a guard.audit for each", async () => {
    const result = await guardAs("decision-page", "Bash", {
      command:
        "git push origin main && harness harness heavy-run -- rm -f /home/agent/zz",
    });

    expect(result.code).toBe(0);
    expect(result.out).toContain("[guard:role-no-merge]");
    expect(result.out).toContain("[guard:role-worktree]");
    expect(
      result.events
        .filter((e) => e["kind"] === "guard.audit")
        .map((e) => e["label"]),
    ).toEqual(expect.arrayContaining(["role-no-merge", "role-worktree"]));
  });
});

describe("a decision-page command with two heavy runs keeps the warning of each run", () => {
  it("records a guard.audit for the rule of each heavy run", async () => {
    const result = await guardAs("decision-page", "Bash", {
      command:
        "harness harness heavy-run -- git push origin main && harness harness heavy-run -- rm -f /home/agent/zz",
    });

    expect(result.code).toBe(0);
    expect(result.out).toContain("[guard:role-no-merge]");
    expect(result.out).toContain("[guard:role-worktree]");
    expect(
      result.events
        .filter((e) => e["kind"] === "guard.audit")
        .map((e) => e["label"]),
    ).toEqual(expect.arrayContaining(["role-no-merge", "role-worktree"]));
  });
});
