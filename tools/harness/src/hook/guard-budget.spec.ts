// The guard entry with the writer token budget (idea 0088): a writer past the handoff point is stopped
// by the guard itself, and its handoff commands still pass. The rules, the host facts, the ledger, the
// transcript reader and the local flag are mocked (ADR 0098); the budget and the guard are real.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { evaluate, type GuardCall } from "./guard-evaluate.js";
import { readTokens } from "./feedback-tokens.js";
import { localFlagOn } from "./guard-local-flag.js";
import { guard } from "./guard.js";
import {
  hostFacts,
  terminalNotice,
  terminalRoleFacts,
} from "./guard-host-shell.js";
import { launchRoot } from "./guard-launch-root.js";
import { recordEvent } from "./ledger-event.js";
import { allow } from "./guard-verdict.js";
import { HANDOFF_TOKENS } from "./writer-budget.js";

vi.mock("./guard-evaluate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-evaluate.js")>()),
  evaluate: vi.fn(),
}));
vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../guardrail/index.js")>()),
  denyRules: vi.fn(),
  findInventory: vi.fn(),
  modeOf: vi.fn(),
}));
vi.mock("./guard-host-shell.js", () => ({
  helpExemptOn: vi.fn(),
  hostFacts: vi.fn(),
  terminalNotice: vi.fn(),
  terminalRoleFacts: vi.fn(),
}));
vi.mock("./guard-launch-root.js", () => ({ launchRoot: vi.fn() }));
vi.mock("./ledger-event.js", () => ({ recordEvent: vi.fn() }));
vi.mock("./feedback-tokens.js", () => ({ readTokens: vi.fn() }));
vi.mock("./guard-local-flag.js", () => ({ localFlagOn: vi.fn() }));

const WRITER: GuardCall = {
  session_id: "s1",
  transcript_path: "/t/s1.jsonl",
  agent_type: "writer",
  tool_name: "Bash",
  tool_input: { command: "npm test" },
};

/** The one assertion: a fake's parts as CliDeps, whose members the guard never reads here. */
const asCliDeps = (parts: object) => parts as CliDeps;

function fakeDeps() {
  const fs = {
    readFile: vi.fn((_path: string) => Promise.resolve("")),
    hasGlobMatch: vi.fn((_dir: string, _pattern: string) =>
      Promise.resolve(false),
    ),
  };
  const env = { CLAUDE_PROJECT_DIR: "/repo", HOME: "/home/test" };
  return asCliDeps({ env, cwd: "/cwd", fs });
}

beforeEach(() => {
  vi.mocked(evaluate).mockResolvedValue(allow);
  vi.mocked(launchRoot).mockResolvedValue("/repo");
  vi.mocked(recordEvent).mockResolvedValue(undefined);
  vi.mocked(terminalNotice).mockResolvedValue("");
  vi.mocked(terminalRoleFacts).mockResolvedValue({});
  vi.mocked(hostFacts).mockResolvedValue({
    home: "/home/test",
    verifiedBash: false,
  });
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(readTokens).mockResolvedValue({
    total: HANDOFF_TOKENS,
    grew: true,
  });
});

describe("guard writer token budget", () => {
  it("stops a writer past the handoff point with exit 2, naming the budget, and records the block", async () => {
    const deps = fakeDeps();

    expect(await guard(WRITER, deps)).toEqual({
      code: 2,
      stderr: expect.stringMatching(
        /^\[guard:writer-token-budget\] This writer has reached the handoff point of 80,000 cumulative tokens; the limit is 100,000\. Stop the work now\. .+ are allowed\.\n$/,
      ),
    });
    expect(recordEvent).toHaveBeenCalledWith(
      deps,
      "guard.block",
      WRITER,
      undefined,
      expect.objectContaining({ label: "writer-token-budget" }),
    );
  });

  it("lets the same writer run its handoff command at the same count", async () => {
    const handoff: GuardCall = {
      ...WRITER,
      tool_input: { command: "git push -u origin issue-1988-budget" },
    };

    expect(await guard(handoff, fakeDeps())).toEqual({});
  });

  it("lets a writer past the handoff point work on while the local flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);

    expect(await guard(WRITER, fakeDeps())).toEqual({});
  });
});
