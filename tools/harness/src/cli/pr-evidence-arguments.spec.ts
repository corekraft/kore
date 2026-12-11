import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  evidenceArguments,
  reachesCluster,
  writeEvidence,
} from "../evidence/index.js";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { signedBody, withoutSender } from "../sender/index.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";
import { prEvidenceRun } from "./pr-evidence-command.js";

vi.mock("./pr-evidence-route.js", () => ({ onActionsWhenOn: vi.fn() }));
vi.mock("./outcome-provenance.js", () => ({
  liveProofReaders: vi.fn(() => ({})),
}));
vi.mock("../evidence/index.js", () => ({
  evidenceArguments: vi.fn(),
  reachesCluster: vi.fn(),
  writeEvidence: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  signedBody: vi.fn(),
  withoutSender: vi.fn(),
}));
vi.mock("./pr-author-marker.js", () => ({
  evidenceSigned: vi.fn(),
  writerAuthorOf: vi.fn(),
}));
vi.mock("../outcome/index.js", () => ({ recordedOutcomeReader: vi.fn() }));
vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class JudgeFault extends Error {},
}));
vi.mock("../hook/index.js", () => ({
  evaluate: vi.fn(() => Promise.resolve({ action: "allow" })),
  hostFacts: vi.fn(() => Promise.resolve({})),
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

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const PROFILE = { name: "code", from: "shape:impl" } as const;
const LIST = '["--run","npm test"]';

function fixture(
  options: Record<string, string>,
  lists: Record<string, string[]> = {},
) {
  const readFile = vi.fn<(path: string) => Promise<string>>();
  const context = {
    json: false,
    options,
    lists,
    operand: "2192",
    deps: {
      runner: { run: vi.fn() },
      root: () => Promise.resolve("/repo"),
      fs: { readFile, hasGlobMatch: vi.fn() },
      env: {},
      stdout: vi.fn(),
    },
  } as unknown as CommandContext;
  return { context, readFile };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(2192);
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(reachesCluster).mockReturnValue(false);
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(signedBody).mockImplementation((_env, _command, body) => ({
    body,
  }));
  vi.mocked(writeEvidence).mockResolvedValue({
    head: HEAD,
    runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    profile: PROFILE,
  } as never);
});

describe("pr evidence --args-json takes its arguments from one checked list", () => {
  it("writes the evidence for the commands and tests the list names", async () => {
    vi.mocked(evidenceArguments).mockReturnValue({
      commands: ["npm test", "npm run lint"],
      tests: ["npm run spec"],
    });
    const { context } = fixture({ "args-json": LIST });

    expect(await prEvidenceRun(context)).toBe(0);

    expect(evidenceArguments).toHaveBeenCalledWith(LIST);
    expect(vi.mocked(writeEvidence).mock.calls[0]?.[1]).toMatchObject({
      pr: 2192,
      commands: ["npm test", "npm run lint"],
      tests: ["npm run spec"],
    });
  });

  it("hands the writer the diagram text as given, and reads no file for it", async () => {
    vi.mocked(evidenceArguments).mockReturnValue({
      commands: ["npm test"],
      tests: [],
      diagram: "graph TD; A-->B",
    });
    const { context, readFile } = fixture({ "args-json": LIST });

    await prEvidenceRun(context);

    const diagram = vi.mocked(writeEvidence).mock.calls[0]?.[1].diagram;
    expect(await diagram?.read(diagram.path)).toBe("graph TD; A-->B");
    expect(readFile).not.toHaveBeenCalled();
  });

  it("reports a refused list and writes nothing", async () => {
    const refusal = new JudgeError("The evidence workflow accepts only --run.");
    vi.mocked(evidenceArguments).mockImplementation(() => {
      throw refusal;
    });
    const { context } = fixture({ "args-json": LIST });

    expect(await prEvidenceRun(context)).toBe(1);

    expect(failed).toHaveBeenCalledWith(context, refusal);
    expect(writeEvidence).not.toHaveBeenCalled();
  });

  it.each([
    ["--run", { options: {}, lists: { run: ["npm test"] } }],
    ["--test", { options: {}, lists: { test: ["npm test"] } }],
    ["--diagram", { options: { diagram: "d.mmd" }, lists: {} }],
  ])(
    "refuses --args-json beside %s, so one list holds all the arguments",
    async (flag, extra) => {
      const { context } = fixture(
        { "args-json": LIST, ...extra.options },
        extra.lists,
      );

      expect(await prEvidenceRun(context)).toBe(1);

      const error = vi.mocked(failed).mock.calls[0]?.[1];
      expect(error).toBeInstanceOf(JudgeError);
      expect(error).toMatchObject({
        message: `--args-json carries every argument in one list, so it cannot come with ${flag}. Put ${flag} in the list or drop --args-json, then rerun harness pr evidence.`,
      });
      expect(evidenceArguments).not.toHaveBeenCalled();
      expect(writeEvidence).not.toHaveBeenCalled();
    },
  );
});
