import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { HC_AUDIT, HC_LAUNCH_AUDIT } from "../../src/hook/index.js";
import { INVENTORY_PATH } from "../../src/guardrail/index.js";
import {
  committedInventoryText,
  testHarness,
} from "../../src/testing/index.js";
import type { FakeResponse } from "../../src/testing/index.js";

const ROOT = "/repo";
const WRITER_RECORD = JSON.stringify({
  name: "hc-writer",
  paneId: "",
  backend: "hc",
  terminal: "t7",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
});
const LIVE_WRITER = JSON.stringify({
  id: "t7",
  name: "hc-writer",
  parent: "t3",
  state: "live",
  status: "working",
  labels: { "kore-session": "hc-writer", role: "writer" },
  cwd: ROOT,
});
const HC_CONFIRMS_WRITER: FakeResponse[] = [
  {
    match: (command, args) => command === "hc" && args[0] === "get",
    result: { stdout: LIVE_WRITER },
  },
];

async function guard(
  command: string,
  env: Record<string, string>,
  files: Record<string, string>,
  responses: FakeResponse[] = [],
) {
  const h = testHarness({
    env: { CLAUDE_PROJECT_DIR: ROOT, KORE_ROOT: ROOT, ...env },
    files: { [ROOT + "/" + INVENTORY_PATH]: committedInventoryText, ...files },
    responses,
  });
  h.deps.stdin = () =>
    Promise.resolve(
      JSON.stringify({
        session_id: "s1",
        cwd: ROOT,
        tool_name: "Bash",
        tool_input: { command },
      }),
    );
  const code = await run(["hook", "guard"], h.deps);
  return { code, out: h.out(), err: h.err() };
}

const inWriterTerminal = (command: string) =>
  guard(
    command,
    { HC_TERMINAL_ID: "t7" },
    {
      [ROOT + "/.kore/state/sessions"]: "",
      [ROOT + "/.kore/state/sessions/hc-writer.json"]: WRITER_RECORD,
    },
    HC_CONFIRMS_WRITER,
  );

describe("the writer's raw hc writes in an hc terminal", () => {
  it.each(HC_AUDIT.map((c) => c.input))(
    "warns, and does not block, on %s",
    async (command) => {
      const result = await inWriterTerminal(command);

      expect(result.code, result.err).toBe(0);
      expect(result.out).toContain("[guard:role-hc-raw]");
    },
  );
});

describe("a bare hc launch of claude, in audit mode (plan 16, Step 4)", () => {
  it.each(
    HC_LAUNCH_AUDIT.filter((c) => c.role === undefined).map((c) => c.input),
  )(
    "warns, and does not block, on %s outside an hc terminal",
    async (command) => {
      const result = await guard(command, {}, {});

      expect(result.code, result.err).toBe(0);
      expect(result.out).toContain("[guard:bare-agent-start-hc]");
    },
  );

  it("warns on the writer's hc launch under both its audit rules", async () => {
    const result = await inWriterTerminal(
      "hc run --bg -- claude --agent writer brief",
    );

    expect(result.code, result.err).toBe(0);
    expect(result.out).toContain("[guard:bare-agent-start-hc]");
    expect(result.out).toContain("[guard:role-hc-raw]");
  });
});
