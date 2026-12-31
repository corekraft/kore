import { describe, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import type { ProofCalls } from "./openbao-local-login-calls.js";
import { bootstrapLogin } from "./openbao-local-login-bootstrap.js";
import { applyVaultStack } from "./openbao-local-login-stack.js";
import type { StateFiles } from "./openbao-local-login-state.js";
import { applyStack, type ApplyDeps } from "./openbao-local-chain-apply.js";

vi.mock("./openbao-local-login-bootstrap.js", () => ({
  bootstrapLogin: vi.fn(),
}));

vi.mock("./openbao-local-login-stack.js", () => ({
  applyVaultStack: vi.fn(),
  portListens: vi.fn(async () => false),
  waitForPort: vi.fn(async () => undefined),
  planFileOf: (directory: string) => `${directory}/plan.tfplan`,
  stateFileOf: (directory: string) => `${directory}/terraform.tfstate`,
  stackShow: vi.fn(async () => "{}"),
}));

const files = {} as unknown as StateFiles;

function depsFor(): ApplyDeps {
  return {
    runner: {} as unknown as Runner,
    calls: {} as unknown as ProofCalls,
    root: "/repo",
    stateRoot: "/repo/.kore/openbao-local-chain",
    files,
    print: vi.fn(),
  };
}

const target = {
  name: "openbao-vault",
  directory: "infra/tofu/stacks/openbao-vault",
  expectedName: "kore-local",
};

describe("applyStack: the login and the apply", () => {
  test("logs in as the bootstrap account, then applies the stack with its expected name and its own state directory", async () => {
    vi.mocked(bootstrapLogin).mockResolvedValueOnce({
      accepted: true,
      token: "login-token",
      seconds: 900,
    });
    vi.mocked(applyVaultStack).mockResolvedValueOnce({
      applied: true,
      summary: "applied 4 changes; the second plan is empty",
    });

    await applyStack(depsFor(), target);

    expect(applyVaultStack).toHaveBeenCalledWith(
      expect.objectContaining({
        apply: true,
        token: "login-token",
        directory: "infra/tofu/stacks/openbao-vault",
        expectedName: "kore-local",
        stateDirectory: "/repo/.kore/openbao-local-chain/openbao-vault",
      }),
    );
  });

  test("gives applied, with the summary of the stack", async () => {
    vi.mocked(bootstrapLogin).mockResolvedValueOnce({
      accepted: true,
      token: "login-token",
      seconds: 900,
    });
    vi.mocked(applyVaultStack).mockResolvedValueOnce({
      applied: true,
      summary: "applied 4 changes; the second plan is empty",
    });

    const result = await applyStack(depsFor(), target);

    expect(result).toEqual({
      result: "applied",
      message: "openbao-vault: applied 4 changes; the second plan is empty",
    });
  });

  test("gives planned when the stack did not apply", async () => {
    vi.mocked(bootstrapLogin).mockResolvedValueOnce({
      accepted: true,
      token: "login-token",
      seconds: 900,
    });
    vi.mocked(applyVaultStack).mockResolvedValueOnce({
      applied: false,
      summary: "planned 4 changes; nothing is applied",
    });

    const result = await applyStack(depsFor(), target);

    expect(result.result).toBe("planned");
  });
});

describe("applyStack: a refusal by the stack's guard", () => {
  test("gives refused when the stack's guard refuses the expected name", async () => {
    vi.mocked(bootstrapLogin).mockResolvedValueOnce({
      accepted: true,
      token: "login-token",
      seconds: 900,
    });
    vi.mocked(applyVaultStack).mockRejectedValueOnce(
      new Error(
        'tofu plan failed with exit code 1: This stack applies only to the cluster that expected_cluster_name names. The OpenBao at vault_address reports a cluster name other than "kore-nonprod", or no name at all.',
      ),
    );

    const result = await applyStack(depsFor(), {
      ...target,
      expectedName: "kore-nonprod",
    });

    expect(result.result).toBe("refused");
    expect(result.message).toContain("applies only to the cluster");
  });

  test("throws any other failure of the stack, so the run stops at this step", async () => {
    vi.mocked(bootstrapLogin).mockResolvedValueOnce({
      accepted: true,
      token: "login-token",
      seconds: 900,
    });
    vi.mocked(applyVaultStack).mockRejectedValueOnce(
      new Error("tofu apply failed with exit code 1: the provider timed out"),
    );

    await expect(applyStack(depsFor(), target)).rejects.toThrow(
      "the provider timed out",
    );
  });
});

describe("applyStack: a refused login", () => {
  test("refuses to apply when the bootstrap login is refused, and names the reason", async () => {
    vi.mocked(bootstrapLogin).mockResolvedValueOnce({
      accepted: false,
      reason: "permission denied",
    });
    vi.mocked(applyVaultStack).mockClear();

    await expect(applyStack(depsFor(), target)).rejects.toThrow(
      "The bootstrap login was refused: permission denied. Nothing is applied.",
    );
    expect(applyVaultStack).not.toHaveBeenCalled();
  });
});
