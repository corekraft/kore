import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  denyRules,
  findInventory,
  GuardrailError,
  modeOf,
} from "../guardrail/index.js";
import { reachesCluster } from "../evidence/index.js";
import { evaluate, hostFacts, terminalRoleFacts } from "../hook/index.js";
import type { CliDeps, Runner } from "../runtime/index.js";
import { refusalsOf, testFileRefusalsOf } from "./pr-evidence-refusals.js";

vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../guardrail/index.js")>()),
  denyRules: vi.fn(),
  findInventory: vi.fn(),
  modeOf: vi.fn(),
}));
vi.mock("../evidence/index.js", () => ({ reachesCluster: vi.fn() }));
vi.mock("../hook/index.js", () => ({
  evaluate: vi.fn(),
  hostFacts: vi.fn(),
  terminalRoleFacts: vi.fn(),
}));

const deps = {
  env: {},
  fs: { readFile: vi.fn(), hasGlobMatch: vi.fn() },
} as unknown as CliDeps;

const blocked = (rule: string, message: string) =>
  ({ action: "block", rule, message }) as unknown as Awaited<
    ReturnType<typeof evaluate>
  >;
const allowed = { action: "allow" } as unknown as Awaited<
  ReturnType<typeof evaluate>
>;

beforeEach(() => {
  vi.mocked(reachesCluster).mockReturnValue(false);
  vi.mocked(terminalRoleFacts).mockResolvedValue({} as never);
  vi.mocked(hostFacts).mockResolvedValue({} as never);
  vi.mocked(findInventory).mockResolvedValue({ rules: [] } as never);
  vi.mocked(modeOf).mockReturnValue("audit" as never);
  vi.mocked(denyRules).mockReturnValue(["deny-one"] as never);
  vi.mocked(evaluate).mockResolvedValue(allowed);
});

describe("the refusals of pr evidence commands", () => {
  it("names each command that reaches a cluster or that the guard blocks, by its place in the list", async () => {
    vi.mocked(reachesCluster).mockImplementation((c) => c === "kubectl get");
    vi.mocked(evaluate).mockImplementation(async (input) =>
      (input as { tool_input: { command: string } }).tool_input.command ===
      "rm -rf /"
        ? blocked("destructive", "it removes the root")
        : allowed,
    );
    expect(
      await refusalsOf(
        ["npm test", "kubectl get", "rm -rf /"],
        "command",
        deps,
        "/repo",
      ),
    ).toEqual([
      "command 2 reaches a cluster",
      "command 3 is blocked by the destructive rule: it removes the root",
    ]);
  });

  it("does not ask the guard about a command that reaches a cluster", async () => {
    vi.mocked(reachesCluster).mockReturnValue(true);
    expect(await refusalsOf(["kubectl get"], "test", deps, "/repo")).toEqual([
      "test 1 reaches a cluster",
    ]);
    expect(evaluate).not.toHaveBeenCalled();
  });

  it("returns no refusal when the guard allows every command", async () => {
    expect(await refusalsOf(["npm test"], "command", deps, "/repo")).toEqual(
      [],
    );
  });

  it("asks the guard with the repository root as both root and working directory, and the inventory's modes and deny rules", async () => {
    await refusalsOf(["npm test"], "command", deps, "/repo");
    const context = vi.mocked(evaluate).mock.calls[0]?.[1];
    expect(context?.root).toBe("/repo");
    expect(context?.cwd).toBe("/repo");
    expect(context?.modeOf("any" as never)).toBe("audit");
    expect(context?.denyRules).toEqual(["deny-one"]);
  });

  it("enforces every rule and denies nothing extra when the inventory cannot be found", async () => {
    vi.mocked(findInventory).mockRejectedValue(new GuardrailError("missing"));
    await refusalsOf(["npm test"], "command", deps, "/repo");
    const context = vi.mocked(evaluate).mock.calls[0]?.[1];
    expect(context?.modeOf("any" as never)).toBe("enforce");
    expect(context?.denyRules).toEqual([]);
  });

  it("passes on an error that is not a guardrail error", async () => {
    vi.mocked(findInventory).mockRejectedValue(new Error("disk gone"));
    await expect(
      refusalsOf(["npm test"], "command", deps, "/repo"),
    ).rejects.toThrow("disk gone");
  });
});

const runnerAnswering = (regular: number, executable: number) => {
  const run = vi.fn<Runner["run"]>(async (_command, args) => ({
    code: args[0] === "-f" ? regular : executable,
    stdout: "",
    stderr: "",
  }));
  const port: Runner = { run };
  return { run, port };
};

describe("the refusals of named tests that are file paths", () => {
  it("names a test that is a file without an execute bit, and gives the command form", async () => {
    const { port } = runnerAnswering(0, 1);
    expect(
      await testFileRefusalsOf(
        ["tools/harness/src/cli/pr-evidence-command.spec.ts"],
        port,
        "/repo",
      ),
    ).toEqual([
      "test 1 is the file tools/harness/src/cli/pr-evidence-command.spec.ts, which is not executable, so it cannot run as a test. Give a command that runs it, such as mise run test-related tools/harness/src/cli/pr-evidence-command.spec.ts.",
    ]);
  });

  it("names each refused file by its place in the tests", async () => {
    const { port } = runnerAnswering(0, 1);
    const reasons = await testFileRefusalsOf(
      ["npx vitest run a", "tools/x.spec.ts"],
      port,
      "/repo",
    );
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/^test 2 is the file tools\/x\.spec\.ts/);
  });

  it("passes a test that is a file with an execute bit set", async () => {
    const { port } = runnerAnswering(0, 0);
    expect(await testFileRefusalsOf(["./scripts/run"], port, "/repo")).toEqual(
      [],
    );
  });

  it("passes a value that names no file, such as a command name", async () => {
    const { port } = runnerAnswering(1, 1);
    expect(await testFileRefusalsOf(["npx"], port, "/repo")).toEqual([]);
  });

  it("passes a test of more than one word without asking the runner, since a command line is never a file path", async () => {
    const { run, port } = runnerAnswering(0, 1);
    expect(
      await testFileRefusalsOf(["npx vitest run a"], port, "/repo"),
    ).toEqual([]);
    expect(run).not.toHaveBeenCalled();
  });

  it("checks a one-word test against the local repository root", async () => {
    const { run, port } = runnerAnswering(1, 1);
    await testFileRefusalsOf(["tools/x.spec.ts"], port, "/repo");
    expect(run).toHaveBeenCalledWith("test", ["-f", "tools/x.spec.ts"], {
      cwd: "/repo",
    });
  });
});

describe("the command a refusal names for a test file", () => {
  const refusalFor = (path: string, advice: string): string =>
    `test 1 is the file ${path}, which is not executable, so it cannot run as a test. ${advice}`;

  it.each([
    [
      "a unit spec of tools/harness",
      "tools/harness/src/cli/pr-evidence-command.spec.ts",
      "mise run test-related tools/harness/src/cli/pr-evidence-command.spec.ts",
    ],
    [
      "a unit spec of tools/kore",
      "tools/kore/src/app.spec.ts",
      "mise run test-related tools/kore/src/app.spec.ts",
    ],
    [
      "an integration spec of tools/harness",
      "tools/harness/integration/evidence/pr-evidence.spec.ts",
      "npm --prefix tools/harness run test:integration -- integration/evidence/pr-evidence.spec.ts",
    ],
    [
      "an integration spec of tools/kore",
      "tools/kore/integration/app-status.spec.ts",
      "npm --prefix tools/kore run test:integration -- integration/app-status.spec.ts",
    ],
  ])("names the command that runs %s", async (_what, path, command) => {
    const { port } = runnerAnswering(0, 1);
    expect(await testFileRefusalsOf([path], port, "/repo")).toEqual([
      refusalFor(path, `Give a command that runs it, such as ${command}.`),
    ]);
  });

  it.each([
    [
      "a harness test that is not a spec",
      "tools/harness/tests/barrel-rule.test.mjs",
    ],
    ["a kore test that is not a spec", "tools/kore/tests/check.test.mjs"],
    [
      "a live spec of tools/harness, which runs a cluster",
      "tools/harness/src/cli/pr-evidence.live.spec.ts",
    ],
    [
      "a hook test outside both packages",
      ".claude/hooks/build-harness-bundle.test.mjs",
    ],
  ])(
    "names no tool for %s, and asks the writer for the command that runs the test",
    async (_what, path) => {
      const { port } = runnerAnswering(0, 1);
      expect(await testFileRefusalsOf([path], port, "/repo")).toEqual([
        refusalFor(
          path,
          "Give the command that runs this test: a shell line that runs the file, not its bare path.",
        ),
      ]);
    },
  );
});
