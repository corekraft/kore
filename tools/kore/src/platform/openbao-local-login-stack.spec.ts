import { describe, expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import { applyVaultStack } from "./openbao-local-login-stack.js";

interface Recorded {
  line: string;
  env?: NodeJS.ProcessEnv | undefined;
}

interface Plan {
  actions: string[][];
  secondPlanCode?: number;
}

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
const token = "hvs.stack-token";

function planJson(actions: string[][]): string {
  return JSON.stringify({
    resource_changes: actions.map((change, index) => ({
      address: `vault_mount.item${index}`,
      change: { actions: change },
    })),
  });
}

function stackWith(plan: Plan): { runner: Runner; recorded: Recorded[] } {
  const recorded: Recorded[] = [];
  const runner = {
    run: async (
      command: string,
      args: readonly string[],
      options?: { env?: NodeJS.ProcessEnv },
    ): Promise<RunResult> => {
      const line = [command, ...args].join(" ");
      recorded.push({ line, env: options?.env });
      if (line.includes("get configmap")) {
        return ok("ca-pem\n");
      }
      if (line.includes(" show ")) {
        return ok(planJson(plan.actions));
      }
      if (line.includes("-detailed-exitcode")) {
        return { stdout: "", stderr: "", code: plan.secondPlanCode ?? 0 };
      }
      return ok();
    },
  } as unknown as Runner;
  return { runner, recorded };
}

function optionsFor(runner: Runner, apply: boolean) {
  return {
    runner,
    calls: new ProofCalls(runner),
    root: "/repo",
    workdir: "/scratch",
    apply,
    token,
    print: vi.fn(),
    waitForPort: vi.fn(async () => undefined),
  };
}

describe("applyVaultStack: the plan", () => {
  test("reads the plan and stops before any apply when apply is not set", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });
    const options = optionsFor(runner, false);

    const result = await applyVaultStack(options);

    expect(result).toEqual({
      applied: false,
      summary: "planned 1 changes; stop for a yes, then rerun with --apply",
    });
    expect(options.print).toHaveBeenCalledWith("  create vault_mount.item0");
    expect(recorded.some(({ line }) => line.split(" ").includes("apply"))).toBe(
      false,
    );
  });

  test("refuses a plan that deletes an object, before any apply", async () => {
    const { runner, recorded } = stackWith({
      actions: [["delete", "create"]],
    });

    await expect(applyVaultStack(optionsFor(runner, true))).rejects.toThrow(
      /deletes or replaces 1 object/,
    );
    expect(recorded.some(({ line }) => line.split(" ").includes("apply"))).toBe(
      false,
    );
  });
});

describe("applyVaultStack: the apply", () => {
  test("applies the plan and reports that the second plan is empty", async () => {
    const { runner } = stackWith({ actions: [["create"]] });

    const result = await applyVaultStack(optionsFor(runner, true));

    expect(result).toEqual({
      applied: true,
      summary: "applied 1 changes; the second plan is empty",
    });
  });

  test("refuses to finish when the second plan after the apply still has changes", async () => {
    const { runner } = stackWith({
      actions: [["create"]],
      secondPlanCode: 2,
    });

    await expect(applyVaultStack(optionsFor(runner, true))).rejects.toThrow(
      "the second plan after the apply failed with exit code 2",
    );
  });

  test("gives the stack the token in its environment and keeps it out of the arguments", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });

    await applyVaultStack(optionsFor(runner, true));

    const withEnv = recorded.filter(({ env }) => env !== undefined);
    expect(withEnv.length).toBeGreaterThan(0);
    for (const { line, env } of withEnv) {
      expect(env?.VAULT_TOKEN).toBe(token);
      expect(line).not.toContain(token);
    }
  });
});
