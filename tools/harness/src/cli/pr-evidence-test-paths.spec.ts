import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeEvidence } from "../evidence/index.js";
import type { CommandContext } from "../runtime/index.js";
import { prEvidenceRun } from "./pr-evidence-command.js";
import { refusalsOf, testFileRefusalsOf } from "./pr-evidence-refusals.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";

vi.mock("./pr-evidence-route.js", () => ({ onActionsWhenOn: vi.fn() }));
vi.mock("./pr-evidence-refusals.js", () => ({
  refusalsOf: vi.fn(),
  testFileRefusalsOf: vi.fn(),
}));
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
vi.mock("./judge-shared.js", () => ({
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));

const SPEC = "tools/harness/src/cli/pr-evidence-command.spec.ts";
const REASON = `test 1 is the file ${SPEC}, which is not executable, so it cannot run as a test. Give a command that runs it: for a spec under tools/harness or tools/kore, mise run test-related ${SPEC}; for any other file, the command that runs that kind of file, such as node --test ${SPEC}.`;

function fixture(tests: string[]) {
  const run = vi.fn();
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
  vi.mocked(refusalsOf).mockResolvedValue([]);
  vi.mocked(testFileRefusalsOf).mockResolvedValue([REASON]);
});

describe("pr evidence refuses a named test that is a file path", () => {
  it("reports the reason that names a test file without an execute bit, and runs no evidence", async () => {
    const { context } = fixture([SPEC]);
    expect(await prEvidenceRun(context)).toBe(1);
    expect(vi.mocked(failed).mock.calls[0]?.[1]).toMatchObject({
      message: expect.stringContaining(REASON),
    });
    expect(writeEvidence).not.toHaveBeenCalled();
  });

  it("checks the named tests against the repository root", async () => {
    const { context, run } = fixture([SPEC]);
    await prEvidenceRun(context);
    expect(testFileRefusalsOf).toHaveBeenCalledWith([SPEC], { run }, "/repo");
  });
});
