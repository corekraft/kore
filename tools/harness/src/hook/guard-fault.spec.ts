import { beforeEach, describe, expect, it, vi } from "vitest";
import { testHarness } from "../testing/index.js";
import { guardHook } from "./guard.js";
import { launchRoot } from "./guard-launch-root.js";
import { recordEvent } from "./ledger-event.js";

vi.mock("./guard-launch-root.js", () => ({ launchRoot: vi.fn() }));
vi.mock("./ledger-event.js", () => ({ recordEvent: vi.fn() }));
vi.mock("./guard-host-shell.js", () => ({
  helpExemptOn: vi.fn(async () => false),
  hostFacts: vi.fn(async () => ({ home: "/home/test", verifiedBash: false })),
  terminalNotice: vi.fn(async () => ""),
  terminalRoleFacts: vi.fn(async () => ({})),
}));

const DESTRUCTIVE = {
  session_id: "s1",
  tool_name: "Bash",
  tool_input: { command: "k3d cluster delete kore-local" },
};

beforeEach(() => {
  vi.mocked(recordEvent).mockResolvedValue(undefined);
});

describe("guard: a fault in a lookup before it judges the call", () => {
  it("exits 2 and names the failed lookup, so Claude Code blocks the call", async () => {
    vi.mocked(launchRoot).mockRejectedValueOnce(new Error("root lookup broke"));
    const h = testHarness();
    h.deps.stdin = () => Promise.resolve(JSON.stringify(DESTRUCTIVE));

    const code = await guardHook.run({
      json: false,
      options: {},
      deps: h.deps,
    });

    expect(code).toBe(2);
    expect(h.err()).toContain("root lookup broke");
  });
});
