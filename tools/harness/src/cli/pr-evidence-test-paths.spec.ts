import { beforeEach, describe, expect, it, vi } from "vitest";
import { evaluate } from "../hook/index.js";
import { reachesCluster, writeEvidence } from "../evidence/index.js";
import type { CommandContext } from "../runtime/index.js";
import { prEvidenceRun } from "./pr-evidence-command.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";

vi.mock("./pr-evidence-route.js", () => ({ onActionsWhenOn: vi.fn() }));
vi.mock("../evidence/index.js", () => ({
  reachesCluster: vi.fn(),
  writeEvidence: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  signedBody: vi.fn(),
  withoutSender: vi.fn(),
}));
vi.mock("../outcome/index.js", () => ({ recordedOutcomeReader: vi.fn() }));
vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeFault extends Error {},
}));
vi.mock("../hook/index.js", () => ({
  evaluate: vi.fn(),
  hostFacts: vi.fn(() =>
    Promise.resolve({ home: "/home/agent", verifiedBash: false }),
  ),
  terminalRoleFacts: vi.fn(() => Promise.resolve({})),
}));
vi.mock("../guardrail/index.js", () => ({
  GuardrailError: class GuardrailFault extends Error {},
  findInventory: vi.fn(() => Promise.resolve({})),
  modeOf: vi.fn(() => "enforce"),
  denyRules: vi.fn(() => []),
}));
vi.mock("./judge-shared.js", () => ({
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));

const SPEC = "tools/harness/src/cli/pr-evidence-command.spec.ts";

function fixture(tests: string[], executable: boolean) {
  const run = vi.fn(async (_command: string, args: string[]) => ({
    code: args[0] === "-f" || executable ? 0 : 1,
    stdout: "",
    stderr: "",
  }));
  const context = {
    json: false,
    options: {},
    lists: { run: ["npm test"], test: tests },
    operand: "2192",
    deps: {
      runner: { run },
      root: () => Promise.resolve("/repo"),
      fs: { readFile: vi.fn(), hasGlobMatch: vi.fn() },
      cwd: "/work",
      env: {},
      stdout: vi.fn(),
      stderr: vi.fn(),
    },
  } as unknown as CommandContext;
  return { context, run };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(2192);
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(reachesCluster).mockReturnValue(false);
  vi.mocked(evaluate).mockResolvedValue({ action: "allow" } as never);
});

describe("pr evidence refuses a named test that is a file path", () => {
  it("refuses a named test that is a file without an execute bit, gives the command form, and runs no evidence", async () => {
    const { context, run } = fixture([SPEC], false);
    expect(await prEvidenceRun(context)).toBe(1);
    expect(vi.mocked(failed).mock.calls[0]?.[1]).toMatchObject({
      message: expect.stringContaining(
        `test 1 is the file ${SPEC}, which is not executable, so it cannot run as a test. Give a command that runs it, such as mise run test-related ${SPEC}.`,
      ),
    });
    expect(run.mock.calls.map(([command]) => command)).toEqual([
      "test",
      "test",
    ]);
    expect(writeEvidence).not.toHaveBeenCalled();
  });
});
