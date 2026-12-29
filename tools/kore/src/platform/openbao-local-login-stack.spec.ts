import { describe, expect, test, vi } from "vitest";
import { applyVaultStack } from "./openbao-local-login-stack.js";
import {
  optionsFor,
  stackWith,
  token,
} from "./openbao-local-login-stack-support.js";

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

describe("applyVaultStack: the reported name before the apply", () => {
  test("prints vault_address, expected_cluster_name and the reported name before the apply call, reading the name from the address the stack uses", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });
    const printed: { line: string; callsBefore: number }[] = [];
    const reportedName = vi.fn(async () => "kore-local");
    const options = optionsFor(runner, true, {
      print: (line) => printed.push({ line, callsBefore: recorded.length }),
      reportedName,
    });

    await applyVaultStack(options);

    const applyAt = recorded.findIndex(({ line }) =>
      line.split(" ").includes("apply"),
    );
    const tofu = recorded.find(({ line }) => line.startsWith("tofu "));
    const address = tofu?.env?.TF_VAR_vault_address ?? "";
    expect(address).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(reportedName).toHaveBeenCalledWith(address, token);
    const pair = printed.find(({ line }) => line.startsWith("vault_address="));
    expect(pair?.line).toBe(
      `vault_address=${address} expected_cluster_name=kore-local`,
    );
    const reported = printed.find(({ line }) =>
      line.startsWith("reported_cluster_name="),
    );
    expect(reported?.line).toBe(
      `reported_cluster_name=kore-local from vault_address=${address}`,
    );
    expect(pair?.callsBefore).toBeLessThanOrEqual(applyAt);
    expect(reported?.callsBefore).toBeLessThanOrEqual(applyAt);
  });

  test("stops before the apply call when the reported name is another cluster, and names both values", async () => {
    const { runner, recorded } = stackWith({ actions: [["create"]] });
    const options = optionsFor(runner, true, {
      reportedName: async () => "kore-nonprod",
    });

    await expect(applyVaultStack(options)).rejects.toThrow(
      /The run wrote nothing\. .*reports the cluster name "kore-nonprod", and expected_cluster_name is "kore-local"/,
    );
    expect(options.print).toHaveBeenCalledWith(
      expect.stringMatching(
        /^reported_cluster_name=kore-nonprod from vault_address=/,
      ),
    );
    expect(recorded.some(({ line }) => line.split(" ").includes("apply"))).toBe(
      false,
    );
  });
});
