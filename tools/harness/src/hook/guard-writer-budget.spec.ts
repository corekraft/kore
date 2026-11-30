// The guard entry and the writer token budget (idea 0088): the guard hands the rules' verdict to the
// budget, and the budget's verdict decides the host's output. The budget, the evaluator, the
// inventory, the ledger and the hash are mocked, as in guard.spec.ts (ADR 0098); the budget's own
// rules are proved in writer-budget.spec.ts, and the two together in the integration tier.

import { createHash, type Hash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import {
  GuardrailError,
  denyRules,
  findInventory,
  modeOf,
  type Inventory,
} from "../guardrail/index.js";
import {
  asCall,
  evaluate,
  withWriterBudget,
  type GuardCall,
} from "./guard-evaluate.js";
import { guard } from "./guard.js";
import {
  hostFacts,
  terminalNotice,
  terminalRoleFacts,
} from "./guard-host-shell.js";
import { launchRoot } from "./guard-launch-root.js";
import { recordEvent } from "./ledger-event.js";
import { allow, type Verdict } from "./guard-verdict.js";
import { blockVerdict } from "./guard-entry-support.js";

vi.mock("node:crypto", () => ({ createHash: vi.fn() }));
vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../guardrail/index.js")>()),
  denyRules: vi.fn(),
  findInventory: vi.fn(),
  modeOf: vi.fn(),
}));
vi.mock("./guard-evaluate.js", () => ({
  asCall: vi.fn(),
  evaluate: vi.fn(),
  withWriterBudget: vi.fn(),
}));
vi.mock("./guard-host-shell.js", () => ({
  factoryRolesFor: vi.fn(),
  helpExemptOn: vi.fn(),
  hostFacts: vi.fn(),
  terminalNotice: vi.fn(),
  terminalRoleFacts: vi.fn(),
}));
vi.mock("./guard-launch-root.js", () => ({ launchRoot: vi.fn() }));
vi.mock("./ledger-event.js", () => ({ recordEvent: vi.fn() }));

/** The one assertion: a fake's parts as CliDeps, whose members the unit never reads. */
const asCliDeps = (parts: object) => parts as CliDeps;
/** The one assertion: a hash fake with the two members the guard reads, as a Hash. */
const asHash = (parts: object) => parts as Hash;
/** A hash whose digest is fixed; update returns the same hash, as the real one does. */
const fakeHash = (digest: string) => {
  const hash = { update: () => hash, digest: () => digest };
  return asHash(hash);
};

const CALL: GuardCall = {
  session_id: "s1",
  transcript_path: "/t/s1.jsonl",
  agent_type: "writer",
  tool_name: "Bash",
  tool_input: { command: "npm test" },
};
const EMPTY: Inventory = { guardrails: [] };
const WARNING: Verdict = {
  action: "warn",
  rule: "bare-glob",
  message: "[guard:bare-glob] quote it",
};

/** Typed CliDeps for one run under /repo, with a file system whose reads are mocks. */
function fakeDeps() {
  const fs = {
    readFile: vi.fn((_path: string) => Promise.resolve("")),
    hasGlobMatch: vi.fn((_dir: string, _pattern: string) =>
      Promise.resolve(false),
    ),
  };
  const env = { CLAUDE_PROJECT_DIR: "/repo", HOME: "/home/test" };
  return { deps: asCliDeps({ env, cwd: "/cwd", fs }), fs };
}

beforeEach(() => {
  vi.mocked(asCall).mockReturnValue(CALL);
  vi.mocked(evaluate).mockResolvedValue(WARNING);
  vi.mocked(withWriterBudget).mockResolvedValue(allow);
  vi.mocked(findInventory).mockResolvedValue(EMPTY);
  vi.mocked(modeOf).mockReturnValue("enforce");
  vi.mocked(denyRules).mockReturnValue([]);
  vi.mocked(recordEvent).mockResolvedValue(undefined);
  vi.mocked(terminalRoleFacts).mockResolvedValue({});
  vi.mocked(terminalNotice).mockResolvedValue("");
  vi.mocked(launchRoot).mockResolvedValue("/repo");
  vi.mocked(hostFacts).mockResolvedValue({
    home: "/home/test",
    verifiedBash: false,
  });
  vi.mocked(createHash).mockReturnValue(fakeHash("0123456789abcdef9999"));
});

describe("guard: the writer token budget decides the final verdict", () => {
  it("hands the rules' verdict, the call, the file system and the root to the budget, once", async () => {
    const { deps, fs } = fakeDeps();

    await guard({}, deps);

    expect(withWriterBudget).toHaveBeenCalledExactlyOnceWith(
      WARNING,
      CALL,
      fs,
      "/repo",
      expect.any(Function),
    );
  });

  it("gives the budget the inventory's mode for each rule, so the writer-token-budget rule's mode decides", async () => {
    vi.mocked(modeOf).mockReturnValue("audit");
    const { deps } = fakeDeps();

    await guard({}, deps);

    const [, , , , modeOfRule] =
      vi.mocked(withWriterBudget).mock.calls[0] ?? [];
    expect(modeOfRule?.("writer-token-budget")).toBe("audit");
    expect(modeOf).toHaveBeenCalledWith(EMPTY, "writer-token-budget");
  });

  it("gives every rule enforce when the inventory is missing, so the budget blocks", async () => {
    vi.mocked(findInventory).mockRejectedValue(
      new GuardrailError("the inventory is missing"),
    );
    const { deps } = fakeDeps();

    await guard({}, deps);

    const [, , , , modeOfRule] =
      vi.mocked(withWriterBudget).mock.calls[0] ?? [];
    expect(modeOfRule?.("writer-token-budget")).toBe("enforce");
    expect(modeOf).not.toHaveBeenCalled();
  });

  it("exits 0 with the budget's warning as context, and records the audit, when the budget warns", async () => {
    vi.mocked(modeOf).mockReturnValue("audit");
    vi.mocked(withWriterBudget).mockResolvedValue({
      action: "warn",
      rule: "writer-token-budget",
      message: "[guard:writer-token-budget] hand back now",
    });
    const { deps } = fakeDeps();

    expect(await guard({}, deps)).toEqual({
      stdout: expect.stringContaining(
        "[guard:writer-token-budget] hand back now",
      ),
    });
    expect(recordEvent).toHaveBeenCalledWith(
      deps,
      "guard.audit",
      CALL,
      undefined,
      { label: "writer-token-budget" },
    );
    expect(recordEvent).not.toHaveBeenCalledWith(
      deps,
      "guard.block",
      expect.anything(),
      undefined,
      expect.anything(),
    );
  });
});

describe("guard: the writer token budget's stop and let-through", () => {
  it("blocks with exit 2 and records the failed end and the block when the budget stops the call", async () => {
    vi.mocked(withWriterBudget).mockResolvedValue(
      blockVerdict("writer-token-budget", "hand back now"),
    );
    const { deps } = fakeDeps();

    expect(await guard({}, deps)).toEqual({
      code: 2,
      stderr: "[guard:writer-token-budget] hand back now\n",
    });
    expect(recordEvent).toHaveBeenCalledWith(deps, "tool.end", CALL, "failure");
    expect(recordEvent).toHaveBeenCalledWith(
      deps,
      "guard.block",
      CALL,
      undefined,
      {
        label: "writer-token-budget",
        id: "guard.block:s1:writer-token-budget:0123456789abcdef",
      },
    );
  });

  it("gives no output and records no block when the budget lets the call through", async () => {
    const { deps } = fakeDeps();

    expect(await guard({}, deps)).toEqual({});
    expect(recordEvent).not.toHaveBeenCalledWith(
      deps,
      "guard.block",
      expect.anything(),
      undefined,
      expect.anything(),
    );
    expect(recordEvent).not.toHaveBeenCalledWith(
      deps,
      "guard.audit",
      expect.anything(),
      undefined,
      expect.anything(),
    );
  });
});
