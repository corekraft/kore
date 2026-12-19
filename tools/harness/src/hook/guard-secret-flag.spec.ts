import { beforeEach, describe, expect, it, vi } from "vitest";
import { asCall, evaluate } from "./guard-evaluate.js";
import { guard } from "./guard.js";
import { hostFacts, secretNarrowOn } from "./guard-host-shell.js";
import { launchRoot } from "./guard-launch-root.js";
import { allow } from "./guard-verdict.js";
import type { CliDeps } from "../runtime/index.js";

vi.mock("./io.js", () => ({ hookCommand: vi.fn() }));
vi.mock("../guardrail/index.js", () => ({
  denyRules: vi.fn(() => []),
  findInventory: vi.fn(() => Promise.resolve({ guardrails: [] })),
  GuardrailError: class extends Error {},
  modeOf: vi.fn(() => "enforce"),
}));
vi.mock("./guard-evaluate.js", () => ({
  asCall: vi.fn(),
  evaluate: vi.fn(),
  withWriterBudget: vi.fn((verdict: unknown) => Promise.resolve(verdict)),
}));
vi.mock("./guard-host-shell.js", () => ({
  helpExemptOn: vi.fn(),
  hostFacts: vi.fn(),
  secretNarrowOn: vi.fn(),
  terminalNotice: vi.fn(() => Promise.resolve("")),
  terminalRoleFacts: vi.fn(() => Promise.resolve({})),
}));
vi.mock("./guard-launch-root.js", () => ({ launchRoot: vi.fn() }));
vi.mock("./ledger-event.js", () => ({ recordEvent: vi.fn() }));

const deps = {
  env: { CLAUDE_PROJECT_DIR: "/repo", HOME: "/home/test" },
  cwd: "/cwd",
  fs: { readFile: vi.fn(), hasGlobMatch: vi.fn() },
} as unknown as CliDeps;

beforeEach(() => {
  vi.mocked(asCall).mockReturnValue({
    session_id: "s1",
    tool_name: "Bash",
    tool_input: { command: "git commit -m x" },
  });
  vi.mocked(evaluate).mockResolvedValue(allow);
  vi.mocked(launchRoot).mockResolvedValue("/repo");
  vi.mocked(hostFacts).mockResolvedValue({
    home: "/home/test",
    verifiedBash: false,
  });
});

describe("guard secret-output flag", () => {
  it("gives the bash rule the narrowed check while the secret-output-check flag is on", async () => {
    vi.mocked(secretNarrowOn).mockResolvedValue(true);
    await guard({ tool_name: "Bash" }, deps);
    expect(evaluate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ secretNarrow: true }),
    );
  });

  it("gives the bash rule the original check while the secret-output-check flag is off", async () => {
    vi.mocked(secretNarrowOn).mockResolvedValue(false);
    await guard({ tool_name: "Bash" }, deps);
    expect(evaluate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ secretNarrow: false }),
    );
  });
});
