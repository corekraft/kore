import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
vi.mock("./io.js", () => ({ hookCommand: vi.fn() }));
import { asCall, evaluate, type GuardCall } from "./guard-evaluate.js";
import { guard } from "./guard.js";
import {
  hostFacts,
  terminalNotice,
  terminalRoleFacts,
} from "./guard-host-shell.js";
import { launchRoot } from "./guard-launch-root.js";
import { recordEvent } from "./ledger-event.js";
import { allow } from "./guard-verdict.js";

vi.mock("../guardrail/index.js", () => ({
  denyRules: vi.fn(() => []),
  findInventory: vi.fn(async () => ({ guardrails: [] })),
  GuardrailError: class GuardrailError extends Error {},
  modeOf: vi.fn(() => "enforce"),
}));
vi.mock("./guard-evaluate.js", () => ({
  asCall: vi.fn(),
  evaluate: vi.fn(),
  withWriterBudget: vi.fn((verdict: unknown) => Promise.resolve(verdict)),
}));
vi.mock("./guard-host-shell.js", () => ({
  helpExemptOn: vi.fn(async () => false),
  hostFacts: vi.fn(),
  secretNarrowOn: vi.fn(),
  terminalNotice: vi.fn(),
  terminalRoleFacts: vi.fn(),
}));
vi.mock("./guard-launch-root.js", () => ({ launchRoot: vi.fn() }));
vi.mock("./ledger-event.js", () => ({ recordEvent: vi.fn() }));

const CALL: GuardCall = {
  session_id: "s1",
  tool_name: "Bash",
  tool_input: { command: "git status" },
};
const deps = {
  env: {},
  cwd: "/cwd",
  fs: { readFile: vi.fn(), hasGlobMatch: vi.fn() },
} as unknown as CliDeps;

beforeEach(() => {
  vi.mocked(asCall).mockReturnValue(CALL);
  vi.mocked(evaluate).mockResolvedValue(allow);
  vi.mocked(recordEvent).mockResolvedValue(undefined);
  vi.mocked(terminalRoleFacts).mockResolvedValue({});
  vi.mocked(terminalNotice).mockResolvedValue("");
  vi.mocked(launchRoot).mockResolvedValue("/repo");
  vi.mocked(hostFacts).mockResolvedValue({
    home: "/home/test",
    verifiedBash: false,
  });
});

describe("guard starts its waits that do not need the launch root", () => {
  it("starts the terminal lookup and the tool start while git still resolves the launch root", async () => {
    let resolveRoot: (root: string) => void = () => undefined;
    vi.mocked(launchRoot).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRoot = resolve;
      }),
    );
    const verdict = guard({}, deps);
    expect(terminalNotice).toHaveBeenCalledWith(deps);
    expect(recordEvent).toHaveBeenCalledWith(
      deps,
      "tool.start",
      CALL,
      undefined,
      {},
    );
    resolveRoot("/repo");
    expect(await verdict).toEqual({});
  });

  it("fails the hook with the terminal lookup's own error when that lookup throws", async () => {
    vi.mocked(terminalNotice).mockRejectedValueOnce(new Error("lookup broke"));
    await expect(guard({}, deps)).rejects.toThrow("lookup broke");
  });

  it("fails the hook with the launch root's error when the terminal lookup also fails", async () => {
    vi.mocked(launchRoot).mockRejectedValueOnce(new Error("root broke"));
    vi.mocked(terminalNotice).mockRejectedValueOnce(new Error("lookup broke"));
    await expect(guard({}, deps)).rejects.toThrow("root broke");
  });
});
