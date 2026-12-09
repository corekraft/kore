import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  denyRules,
  findInventory,
  GuardrailError,
  modeOf,
} from "../guardrail/index.js";
import { reachesCluster } from "../evidence/index.js";
import { evaluate, hostFacts, terminalRoleFacts } from "../hook/index.js";
import type { CliDeps } from "../runtime/index.js";
import { refusalsOf } from "./pr-evidence-refusals.js";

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
