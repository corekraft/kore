import { describe, expect, it, vi } from "vitest";
import { run } from "../cli/index.js";
import { INVENTORY_PATH } from "../guardrail/index.js";
import { committedInventoryText, testHarness } from "../testing/index.js";

vi.mock("./guard-process-kill.js", () => ({
  checkProcessKill: vi.fn(() => {
    throw new Error("boom in the process-kill guard");
  }),
  checkProcessKillTarget: vi.fn(() => null),
  processKillWarning: vi.fn(() => null),
}));

async function guard(command: string) {
  const h = testHarness({
    env: {
      CLAUDE_PROJECT_DIR: "/repo",
      KORE_ROOT: "/repo",
      HOME: "/home/test",
    },
    files: { [`/repo/${INVENTORY_PATH}`]: committedInventoryText },
  });
  h.deps.stdin = () =>
    Promise.resolve(
      JSON.stringify({
        session_id: "s1",
        tool_name: "Bash",
        tool_input: { command },
      }),
    );
  const code = await run(["hook", "guard"], h.deps);
  return { code, out: h.out(), err: h.err() };
}

describe("a fault in the process-kill guard through the guard command", () => {
  it("exits 2 with the hook fault, naming the error", async () => {
    const result = await guard("kill 1");
    expect(result.code).toBe(2);
    expect(result.err).toContain(
      "[hook:guard] failed: boom in the process-kill guard",
    );
  });
});
