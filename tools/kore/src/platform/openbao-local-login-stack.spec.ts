import { describe, expect, test, vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import {
  applyVaultStack,
  type StackOptions,
} from "./openbao-local-login-stack.js";

interface Recorded {
  line: string;
  env?: NodeJS.ProcessEnv | undefined;
}

interface Plan {
  actions: string[][];
  secondPlanCode?: number;
  planFailure?: string;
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

function answer(line: string, plan: Plan): RunResult {
  if (line.includes("get configmap")) {
    return ok("ca-pem\n");
  }
  if (line.includes(" show ")) {
    return ok(planJson(plan.actions));
  }
  if (line.includes("-detailed-exitcode")) {
    return { stdout: "", stderr: "", code: plan.secondPlanCode ?? 0 };
  }
  if (plan.planFailure !== undefined && line.includes(" plan ")) {
    return { stdout: "", stderr: plan.planFailure, code: 1 };
  }
  return ok();
}

function stackWith(
  plan: Plan,
  forwardStderr?: string,
): { runner: Runner; recorded: Recorded[] } {
  const recorded: Recorded[] = [];
  const runner = {
    run: async (
      command: string,
      args: readonly string[],
      options?: { env?: NodeJS.ProcessEnv; signal?: AbortSignal },
    ): Promise<RunResult> => {
      const line = [command, ...args].join(" ");
      recorded.push({ line, env: options?.env });
      if (line.includes("port-forward")) {
        if (forwardStderr !== undefined) {
          throw new CommandError(command, args, {
            stdout: "",
            stderr: forwardStderr,
            code: 1,
          });
        }
        return new Promise<RunResult>((_, reject) => {
          options?.signal?.addEventListener(
            "abort",
            () =>
              reject(
                new CommandError(command, args, {
                  stdout: "",
                  stderr: "",
                  code: 143,
                }),
              ),
            { once: true },
          );
        });
      }
      const result = answer(line, plan);
      if (result.code !== 0) {
        throw new CommandError(command, args, result);
      }
      return result;
    },
  } as unknown as Runner;
  return { runner, recorded };
}

function optionsFor(
  runner: Runner,
  apply: boolean,
  overrides: Partial<StackOptions> = {},
): StackOptions {
  return {
    runner,
    calls: new ProofCalls(runner),
    root: "/repo",
    stateDirectory: "/scratch",
    apply,
    token,
    print: vi.fn(),
    waitForPort: vi.fn(async () => undefined),
    portListens: vi.fn(async () => false),
    checkPlan: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("applyVaultStack: the plan", () => {
  test("reads the plan and stops before any apply when apply is not set", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });
    const options = optionsFor(runner, false);

    const result = await applyVaultStack(options);

    expect(result).toEqual({
      applied: false,
      summary: "planned 1 changes; nothing is applied",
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

  test("tells every tofu command to skip the child token, because the bootstrap policy may not make one", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });

    await applyVaultStack(optionsFor(runner, true));

    const tofu = recorded.filter(({ line }) => line.startsWith("tofu "));
    expect(tofu.length).toBeGreaterThan(0);
    for (const { env } of tofu) {
      expect(env?.TERRAFORM_VAULT_SKIP_CHILD_TOKEN).toBe("true");
    }
  });

  test("names the whole output of a failed plan, with the login token and the other tokens redacted", async () => {
    const loginToken = ["run", "login", "token"].join("-");
    const openBaoToken = ["s", "x".repeat(24)].join(".");
    const { runner } = stackWith({
      actions: [["create"]],
      planFailure: [
        `Error: denied for ${loginToken}`,
        "  at https://10.0.0.1:8200",
        `  with ${openBaoToken}`,
      ].join("\n"),
    });

    await expect(
      applyVaultStack(optionsFor(runner, true, { token: loginToken })),
    ).rejects.toThrow(
      "tofu plan failed with exit code 1: Error: denied for <token>\n  at <address>\n  with <token>",
    );
  });

  test("names kore-local as the expected cluster name in every tofu command", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });

    await applyVaultStack(optionsFor(runner, true));

    const tofu = recorded.filter(({ line }) => line.startsWith("tofu "));
    expect(tofu.length).toBeGreaterThan(0);
    for (const { env } of tofu) {
      expect(env?.TF_VAR_expected_cluster_name).toBe("kore-local");
    }
  });
});

describe("applyVaultStack: the port forward", () => {
  test("refuses to start when port 18200 already has a listener, before the port forward runs", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });

    const options = optionsFor(runner, true, { portListens: async () => true });

    await expect(applyVaultStack(options)).rejects.toThrow(
      /Port 18200 on 127\.0\.0\.1 already has a listener/,
    );
    expect(recorded.some(({ line }) => line.includes("port-forward"))).toBe(
      false,
    );
  });

  test("fails with the error of the port forward when it stops before the port opens", async () => {
    const { runner } = stackWith(
      { actions: [["create"]] },
      "error: unable to listen on any of the requested ports",
    );
    const options = optionsFor(runner, true, {
      waitForPort: () => new Promise<void>(() => undefined),
    });

    await expect(applyVaultStack(options)).rejects.toThrow(
      "unable to listen on any of the requested ports",
    );
  });
});

describe("applyVaultStack: another stack", () => {
  test("plans the stack in the directory it is given, with its variables and its expected name", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });

    await applyVaultStack(
      optionsFor(runner, false, {
        directory: "infra/tofu/stacks/secrets-api",
        expectedName: "kore-nonprod",
        variables: { suborgs: '["acme"]', service_account_name: "secrets-api" },
      }),
    );

    const tofu = recorded.filter(({ line }) => line.startsWith("tofu "));
    expect(tofu[0]?.line).toContain(
      "-chdir=/repo/infra/tofu/stacks/secrets-api",
    );
    expect(tofu[0]?.env?.TF_VAR_expected_cluster_name).toBe("kore-nonprod");
    expect(tofu[0]?.env?.TF_VAR_suborgs).toBe('["acme"]');
    expect(tofu[0]?.env?.TF_VAR_service_account_name).toBe("secrets-api");
  });

  test("keeps the openbao-vault stack and kore-local as the default", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });

    await applyVaultStack(optionsFor(runner, false));

    const tofu = recorded.filter(({ line }) => line.startsWith("tofu "));
    expect(tofu[0]?.line).toContain(
      "-chdir=/repo/infra/tofu/stacks/openbao-vault",
    );
    expect(tofu[0]?.env?.TF_VAR_expected_cluster_name).toBe("kore-local");
  });
});

describe("applyVaultStack: the state directory", () => {
  test("keeps the plan and the state in the state directory, and the provider data beside them", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });

    await applyVaultStack(optionsFor(runner, false));

    const plan = recorded.find(({ line }) => line.includes(" plan "));
    expect(plan?.line).toContain("-state=/scratch/terraform.tfstate");
    expect(plan?.line).toContain("-out=/scratch/plan.tfplan");
    const withData = recorded.find(({ env }) => env?.TF_DATA_DIR !== undefined);
    expect(withData?.env?.TF_DATA_DIR).toBe("/scratch/data");
  });

  test("checks the plan file before any apply, and stops when the check refuses", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });
    const checkPlan = vi.fn<(file: string) => Promise<void>>(async () => {
      throw new Error("the plan holds a secret");
    });

    await expect(
      applyVaultStack(optionsFor(runner, true, { checkPlan })),
    ).rejects.toThrow("the plan holds a secret");
    expect(checkPlan).toHaveBeenCalledWith("/scratch/plan.tfplan");
    expect(recorded.some(({ line }) => line.split(" ").includes("apply"))).toBe(
      false,
    );
  });
});
