import { beforeEach, describe, expect, it, vi } from "vitest";
import { evaluate, type GuardContext } from "../hook/index.js";
import { reachesCluster, writeEvidence } from "../evidence/index.js";
import type { CommandContext } from "../runtime/index.js";
import { signedBody, withoutSender } from "../sender/index.js";
import {
  prEvidenceCommand,
  prEvidenceRun,
  writeEvidenceFor,
} from "./pr-evidence-command.js";
import { JudgeError } from "../judge/index.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";

vi.mock("../evidence/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../evidence/index.js")>()),
  reachesCluster: vi.fn(),
  writeEvidence: vi.fn(),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
  withoutSender: vi.fn(),
}));
vi.mock("../hook/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hook/index.js")>()),
  evaluate: vi.fn(),
  hostFacts: vi.fn(() =>
    Promise.resolve({ home: "/home/agent", verifiedBash: false }),
  ),
  terminalRoleFacts: vi.fn(() => Promise.resolve({})),
}));
vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../guardrail/index.js")>()),
  findInventory: vi.fn(() => Promise.resolve({})),
  modeOf: vi.fn(() => "enforce"),
  denyRules: vi.fn(() => []),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";

function fixture(
  runs: string[] | undefined,
  operand = "2192",
  tests: string[] = [],
) {
  const run = vi.fn<(...args: unknown[]) => Promise<unknown>>();
  const readFile = vi.fn<(path: string) => Promise<string>>();
  readFile.mockResolvedValue("file text");
  const hasGlobMatch =
    vi.fn<(cwd: string, pattern: string) => Promise<boolean>>();
  hasGlobMatch.mockResolvedValue(true);
  const stdout = vi.fn<(text: string) => void>();
  const stderr = vi.fn<(text: string) => void>();
  const context = {
    json: false,
    options: {},
    ...(runs === undefined ? {} : { lists: { run: runs, test: tests } }),
    operand,
    deps: {
      runner: { run },
      root: () => Promise.resolve("/repo"),
      fs: { readFile, hasGlobMatch },
      cwd: "/work",
      env: {},
      stdout,
      stderr,
    },
  } as unknown as CommandContext;
  return { context, run, stdout, stderr, readFile, hasGlobMatch };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(2192);
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  // The guard lets a plain command through unless a test says it blocks.
  vi.mocked(evaluate).mockResolvedValue({ action: "allow" });
  // No command reaches a cluster unless a test says it does.
  vi.mocked(reachesCluster).mockReturnValue(false);
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(signedBody).mockImplementation((_env, _command, body) => ({
    body: `sender: the main session (pr evidence)\n${body}`,
  }));
});

describe("pr evidence refuses before it runs anything", () => {
  it("names the missing --run and runs nothing when no command is given", async () => {
    const { context, run } = fixture(undefined);
    expect(await prEvidenceRun(context)).toBe(1);
    expect(prNumber).toHaveBeenCalledWith("2192", expect.any(String));
    expect(failed).toHaveBeenCalledWith(context, expect.any(JudgeError));
    expect(vi.mocked(failed).mock.calls[0]?.[1]).toMatchObject({
      message: expect.stringContaining("Missing --run."),
    });
    expect(run).not.toHaveBeenCalled();
    expect(writeEvidence).not.toHaveBeenCalled();
  });

  it("refuses a command that reaches a cluster by its place in the list, not by its text", async () => {
    vi.mocked(reachesCluster).mockImplementation(
      (command) => command === "kubectl get pods",
    );
    const { context, run } = fixture(["npm test", "kubectl get pods"]);
    expect(await prEvidenceRun(context)).toBe(1);
    expect(reachesCluster).toHaveBeenCalledWith("kubectl get pods");
    expect(failed).toHaveBeenCalledWith(context, expect.any(JudgeError));
    const error = vi.mocked(failed).mock.calls[0]?.[1];
    expect(error).toMatchObject({
      message: expect.stringContaining("command 2 reaches a cluster"),
    });
    expect(error).toMatchObject({
      message: expect.not.stringContaining("kubectl get pods"),
    });
    expect(run).not.toHaveBeenCalled();
    expect(writeEvidence).not.toHaveBeenCalled();
  });

  it("refuses a command the guard would block, and runs nothing", async () => {
    vi.mocked(evaluate).mockResolvedValue({
      action: "block",
      rule: "destructive",
      message: "Destructive operations need a human's explicit consent.",
    });
    const { context } = fixture(["rm -rf build"]);
    expect(await prEvidenceRun(context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(context, expect.any(JudgeError));
    expect(vi.mocked(failed).mock.calls[0]?.[1]).toMatchObject({
      message: expect.stringContaining(
        "command 1 is blocked by the destructive rule",
      ),
    });
    expect(writeEvidence).not.toHaveBeenCalled();
  });
});

describe("pr evidence hands the guard and the body the facts they read", () => {
  it("judges a command with a context that reads the repository's own files and inventory", async () => {
    let captured: GuardContext | undefined;
    vi.mocked(evaluate).mockImplementation((_payload, ctx) => {
      captured = ctx;
      return Promise.resolve({ action: "allow" });
    });
    vi.mocked(writeEvidence).mockResolvedValue({ head: HEAD, runs: [] });
    const { context, readFile, hasGlobMatch } = fixture(["npm test"]);
    await prEvidenceRun(context);
    expect(captured?.root).toBe("/repo");
    expect(await captured?.readFile("a.txt")).toBe("file text");
    expect(readFile).toHaveBeenCalledWith("a.txt");
    expect(await captured?.globMatches("*.ts")).toBe(true);
    expect(hasGlobMatch).toHaveBeenCalledWith("/repo", "*.ts");
    expect(captured?.modeOf("bare-glob")).toBe("enforce");
  });

  it("signs the body with a sender line for pr evidence, replacing any earlier one", async () => {
    let signed: unknown;
    vi.mocked(withoutSender).mockReturnValue("Summary.\n");
    vi.mocked(signedBody).mockReturnValue({ body: "SIGNED BODY" });
    vi.mocked(writeEvidence).mockImplementation((_runner, input) => {
      signed = input.sign("sender: the main session (pr open)\nSummary.\n");
      return Promise.resolve({ head: HEAD, runs: [] });
    });
    const { context } = fixture(["npm test"]);
    expect(await prEvidenceRun(context)).toBe(0);
    expect(withoutSender).toHaveBeenCalledWith(
      "sender: the main session (pr open)\nSummary.\n",
    );
    expect(signedBody).toHaveBeenCalledWith(
      context.deps.env,
      "pr evidence",
      "Summary.\n",
    );
    expect(signed).toEqual({ body: "SIGNED BODY" });
  });
});

describe("pr evidence writes the section and reports its runs", () => {
  it("exits 0 and says how many runs passed when every command exits 0", async () => {
    vi.mocked(evaluate).mockResolvedValue({ action: "allow" });
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
    const { context, stdout } = fixture(["npm test"]);
    expect(await prEvidenceRun(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      `Evidence written to PR #2192 for head ${HEAD.slice(0, 12)}: 1 run(s), 0 failed.\n`,
    );
    expect(vi.mocked(writeEvidence).mock.calls[0]?.[1]).toMatchObject({
      pr: 2192,
      repo: "corekraft/kore",
      root: "/repo",
      commands: ["npm test"],
    });
  });

  it("still posts a failing run, and exits 1 so the failure is not read as a pass", async () => {
    vi.mocked(evaluate).mockResolvedValue({ action: "allow" });
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [{ command: "npm run lint", code: 1, output: "lint failed\n" }],
    });
    const { context, stdout } = fixture(["npm run lint"]);
    expect(await prEvidenceRun(context)).toBe(1);
    expect(stdout).toHaveBeenCalledWith(expect.stringContaining("1 failed."));
    expect(vi.mocked(repoOf)).toHaveBeenCalled();
  });
});

describe("pr open reuses pr evidence's refusals and write without its printing", () => {
  it("writes the section for a PR number and its commands, and prints nothing itself", async () => {
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
    });
    const { context, stdout } = fixture(["npm test"]);
    const result = await writeEvidenceFor(context, 2203, ["npm test"]);
    expect(result.runs).toHaveLength(1);
    expect(writeEvidence).toHaveBeenCalledWith(
      context.deps.runner,
      expect.objectContaining({ pr: 2203, commands: ["npm test"] }),
    );
    expect(stdout).not.toHaveBeenCalled();
  });

  it("refuses no commands with the missing --run, and runs nothing", async () => {
    const { context, run } = fixture(undefined);
    await expect(writeEvidenceFor(context, 2203, [])).rejects.toThrow(
      "Missing --run.",
    );
    expect(run).not.toHaveBeenCalled();
    expect(writeEvidence).not.toHaveBeenCalled();
  });

  it("refuses a command the guard would block before it writes anything", async () => {
    vi.mocked(evaluate).mockResolvedValue({
      action: "block",
      rule: "bare-glob",
      message: "no",
    });
    const { context } = fixture(["rm -rf x"]);
    await expect(writeEvidenceFor(context, 2203, ["rm -rf x"])).rejects.toThrow(
      "refuses to run 1 command(s)",
    );
    expect(writeEvidence).not.toHaveBeenCalled();
  });
});

describe("pr evidence takes named tests the way it takes commands", () => {
  it("refuses a named test that reaches a cluster, by its place in the tests, and runs nothing", async () => {
    vi.mocked(reachesCluster).mockImplementation(
      (command) => command === "kubectl get pods",
    );
    const { context, run } = fixture(["npm test"], "2192", [
      "npx vitest run a",
      "kubectl get pods",
    ]);
    expect(await prEvidenceRun(context)).toBe(1);
    expect(vi.mocked(failed).mock.calls[0]?.[1]).toMatchObject({
      message: expect.stringContaining("test 2 reaches a cluster"),
    });
    expect(run).not.toHaveBeenCalled();
    expect(writeEvidence).not.toHaveBeenCalled();
  });

  it("refuses a named test the guard would block, and runs nothing", async () => {
    vi.mocked(evaluate).mockResolvedValue({
      action: "block",
      rule: "destructive",
      message: "Destructive operations need a human's explicit consent.",
    });
    const { context } = fixture(["npm test"], "2192", ["rm -rf build"]);
    expect(await prEvidenceRun(context)).toBe(1);
    expect(vi.mocked(failed).mock.calls[0]?.[1]).toMatchObject({
      message: expect.stringContaining(
        "test 1 is blocked by the destructive rule",
      ),
    });
    expect(writeEvidence).not.toHaveBeenCalled();
  });

  it("hands each named test to the writer, in the order given, and declares the flag", async () => {
    vi.mocked(writeEvidence).mockResolvedValue({ head: HEAD, runs: [] });
    const { context } = fixture(["npm test"], "2192", [
      "npx vitest run a",
      "npx vitest run b",
    ]);
    expect(prEvidenceCommand.options).toEqual({ run: "list", test: "list" });
    await prEvidenceRun(context);
    expect(vi.mocked(writeEvidence).mock.calls[0]?.[1]).toMatchObject({
      tests: ["npx vitest run a", "npx vitest run b"],
    });
  });

  it("exits 0 when every --run command exits 0, even when a named test fails at the merge base", async () => {
    vi.mocked(writeEvidence).mockResolvedValue({
      head: HEAD,
      runs: [{ command: "npm test", code: 0, output: "ok\n" }],
      proof: {
        base: "fedcba9876543210fedcba9876543210fedcba98",
        applied: [],
        runs: [{ command: "t", code: 1, output: "x", verdict: "proves" }],
      },
    });
    const { context, stdout } = fixture(["npm test"], "2192", [
      "npx vitest run a",
    ]);
    expect(await prEvidenceRun(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      `Evidence written to PR #2192 for head ${HEAD.slice(0, 12)}: 1 run(s), 0 failed, 1 test(s) at the merge base.\n`,
    );
  });
});
