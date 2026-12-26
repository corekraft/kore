import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  evidenceArguments,
  noTestLine,
  noTestsIn,
  reachesCluster,
  writeEvidence,
} from "../evidence/index.js";
import { evaluate } from "../hook/index.js";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { signedBody, withoutSender } from "../sender/index.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";
import { prEvidenceRun } from "./pr-evidence-command.js";
import { evidenceNoTestFailsOn, onActionsWhenOn } from "./pr-evidence-route.js";

vi.mock("./outcome-provenance.js", () => ({
  liveProofReaders: vi.fn(() => ({})),
}));
vi.mock("../evidence/index.js", () => ({
  evidenceArguments: vi.fn(),
  noTestLine: vi.fn(),
  noTestsIn: vi.fn(() => []),
  reachesCluster: vi.fn(),
  writeEvidence: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  signedBody: vi.fn(),
  withoutSender: vi.fn(),
}));
vi.mock("./pr-author-marker.js");
vi.mock("../outcome/index.js", () => ({ recordedOutcomeReader: vi.fn() }));
vi.mock("../hook/index.js", () => ({
  evaluate: vi.fn(),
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
vi.mock("./pr-evidence-route.js");

const HEAD = "0123456789abcdef0123456789abcdef01234567";

function fixture(
  options: Record<string, string>,
  lists: Record<string, string[]> = {
    run: ["npm test"],
    test: ["npm run spec"],
  },
) {
  return {
    json: false,
    options,
    lists,
    operand: "2192",
    deps: {
      runner: { run: vi.fn() },
      root: () => Promise.resolve("/repo"),
      fs: { readFile: vi.fn(), hasGlobMatch: vi.fn() },
      env: {},
      stdout: vi.fn(),
      stderr: vi.fn(),
    },
  } as unknown as CommandContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(2192);
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(reachesCluster).mockReturnValue(false);
  vi.mocked(evaluate).mockResolvedValue({ action: "allow" });
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(signedBody).mockImplementation((_env, _command, body) => ({
    body,
  }));
  vi.mocked(writeEvidence).mockResolvedValue({
    head: HEAD,
    runs: [],
    profile: { name: "code", from: "shape:impl" },
  } as never);
  vi.mocked(onActionsWhenOn).mockResolvedValue(undefined);
});

describe("pr evidence offers the run to the workflow route first", () => {
  it("writes the evidence here when the route takes no run", async () => {
    const context = fixture({});

    expect(await prEvidenceRun(context)).toBe(0);

    expect(writeEvidence).toHaveBeenCalled();
  });

  it("hands the route the commands, the tests and the --diagram file name", async () => {
    const context = fixture({ diagram: ".kore/d.mmd" });

    await prEvidenceRun(context);

    expect(onActionsWhenOn).toHaveBeenCalledWith(
      context,
      2192,
      {
        commands: ["npm test"],
        tests: ["npm run spec"],
        diagram: ".kore/d.mmd",
      },
      expect.any(Function),
    );
  });

  it("returns the route's exit code and writes nothing here when the route ran the workflow", async () => {
    vi.mocked(onActionsWhenOn).mockResolvedValue(1);

    expect(await prEvidenceRun(fixture({}))).toBe(1);

    expect(writeEvidence).not.toHaveBeenCalled();
  });

  it("lets the route refuse a command the guard blocks, with the same refusal as a run here", async () => {
    vi.mocked(evaluate).mockResolvedValue({
      action: "block",
      rule: "destructive",
      message: "no",
    });
    vi.mocked(onActionsWhenOn).mockImplementation(
      async (_context, _pr, _inputs, refuse) => {
        await refuse();
        return 0;
      },
    );

    expect(await prEvidenceRun(fixture({}))).toBe(1);

    expect(vi.mocked(failed).mock.calls[0]?.[1]).toBeInstanceOf(JudgeError);
    expect(vi.mocked(failed).mock.calls[0]?.[1]).toMatchObject({
      message: expect.stringContaining("command 1 is blocked"),
    });
  });

  it("never offers the workflow's own --args-json run to the route, so the runner cannot start another workflow", async () => {
    vi.mocked(evidenceArguments).mockReturnValue({
      commands: ["npm test"],
      tests: [],
    });
    const context = fixture({ "args-json": '["--run","npm test"]' }, {});

    expect(await prEvidenceRun(context)).toBe(0);

    expect(onActionsWhenOn).not.toHaveBeenCalled();
    expect(writeEvidence).toHaveBeenCalled();
  });
});

it("names a run that ran no test on stderr and in the JSON, and keeps its exit code 0", async () => {
  const empty = { command: "npm test", code: 0, output: "none\n" };
  const named = { ...empty, verdict: "no-match" };
  vi.mocked(writeEvidence).mockResolvedValue({
    head: HEAD,
    runs: [empty],
    proof: { base: "base1", applied: [], runs: [named] },
    profile: { name: "code", from: "shape:impl" },
  } as never);
  vi.mocked(noTestsIn).mockReturnValueOnce(["`npm test` ran no test."]);
  vi.mocked(noTestLine).mockImplementation(
    (why) => `Ran no test (report only): ${why}`,
  );
  const context = { ...fixture({}), json: true };
  const stdout = vi.fn<(text: string) => void>();
  const stderr = vi.fn();
  Object.assign(context.deps, { stdout, stderr });

  expect(await prEvidenceRun(context)).toBe(0);

  expect(noTestsIn).toHaveBeenCalledWith([empty, named]);
  expect(stderr).toHaveBeenCalledWith(
    "Ran no test (report only): `npm test` ran no test.\n",
  );
  expect(JSON.parse(stdout.mock.calls[0]?.[0] ?? "")).toMatchObject({
    noTest: ["`npm test` ran no test."],
  });
});

it("exits 1 on a run that ran no test when the flag says such a run fails", async () => {
  vi.mocked(evidenceNoTestFailsOn).mockResolvedValue(true);
  vi.mocked(writeEvidence).mockResolvedValue({
    head: HEAD,
    runs: [{ command: "npm test", code: 0, output: "none\n" }],
    profile: {
      name: "code",
      from: "shape:impl",
      diagram: true,
      proof: "tests",
    },
  });
  vi.mocked(noTestsIn).mockReturnValueOnce(["why"]);
  vi.mocked(noTestLine).mockReturnValueOnce("fails: why");
  const context = fixture({});
  const stderr = vi.fn();
  Object.assign(context.deps, { stderr });

  expect(await prEvidenceRun(context)).toBe(1);

  expect(vi.mocked(writeEvidence).mock.calls[0]?.[1]).toMatchObject({
    noTestFails: true,
  });
  expect(noTestLine).toHaveBeenCalledWith("why", true);
  expect(stderr).toHaveBeenCalledWith("fails: why\n");
});
