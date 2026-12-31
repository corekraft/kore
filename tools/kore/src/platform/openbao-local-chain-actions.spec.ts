import { describe, expect, test, vi } from "vitest";
import {
  ChainActions,
  vaultStack,
  type ChainDeps,
  type StepResult,
} from "./openbao-local-chain-actions.js";

const open: StepResult = { result: "open", message: "created" };
const paused: StepResult = { result: "paused", message: "deleted" };
const applied: StepResult = { result: "applied", message: "applied" };

function depsWith(overrides: Partial<ChainDeps> = {}): ChainDeps {
  return {
    installAndLogin: vi.fn(async () => undefined),
    open: vi.fn(async () => open),
    pause: vi.fn(async () => paused),
    close: vi.fn(async () => ({ result: "paused", message: "closed" })),
    applyVault: vi.fn(async () => applied),
    applyCredential: vi.fn(async () => ({
      result: "applied",
      message: "credential",
    })),
    applyMadeUp: vi.fn(async () => ({
      result: "applied",
      message: "made-up",
    })),
    applySecretsApi: vi.fn(async () => ({
      result: "applied",
      message: "secrets",
    })),
    writeMadeUp: vi.fn(async () => ({
      result: "written",
      message: "made-up written",
    })),
    restart: vi.fn(async () => ({ result: "restarted", message: "back" })),
    readChecks: vi.fn(async () => ({ result: "read", message: "3 reads" })),
    ...overrides,
  };
}

describe("ChainActions: the reads after the first start", () => {
  test("runs the three reads and gives their result, and does not write", async () => {
    const deps = depsWith();

    const result = await new ChainActions(deps).run("read-first-start");

    expect(deps.readChecks).toHaveBeenCalledTimes(1);
    expect(deps.writeMadeUp).not.toHaveBeenCalled();
    expect(result).toEqual({ result: "read", message: "3 reads" });
  });

  test("lets a failed read throw, so the chain stops with its message", async () => {
    const deps = depsWith({
      readChecks: vi.fn(async () => {
        throw new Error(
          "the policy read back differs. Way back: mise run secrets-local-chain-way-back",
        );
      }),
    });

    await expect(
      new ChainActions(deps).run("read-first-start"),
    ).rejects.toThrow("Way back: mise run secrets-local-chain-way-back");
  });
});

describe("ChainActions: the made-up write", () => {
  test("runs the made-up write and gives its result, and does not close or restart", async () => {
    const deps = depsWith();

    const result = await new ChainActions(deps).run("write-made-up-values");

    expect(deps.writeMadeUp).toHaveBeenCalledTimes(1);
    expect(deps.close).not.toHaveBeenCalled();
    expect(deps.restart).not.toHaveBeenCalled();
    expect(result).toEqual({ result: "written", message: "made-up written" });
  });

  test("gives a refused write as its result, with the path in the message", async () => {
    const refused: StepResult = {
      result: "refused",
      message:
        "kore-workers/globex/made-up-payments: refused: status 400. The role may only create a value.",
    };
    const deps = depsWith({ writeMadeUp: vi.fn(async () => refused) });

    const result = await new ChainActions(deps).run("write-made-up-values");

    expect(result).toBe(refused);
  });

  test("gives the made-up write the record of the run, so that it knows the paths written", async () => {
    const deps = depsWith();
    const written = {
      has: () => false,
      mark: async () => undefined,
    };

    await new ChainActions(deps).run("write-made-up-values", { written });

    expect(deps.writeMadeUp).toHaveBeenCalledWith(written);
  });
});

describe("ChainActions: the first login and the open", () => {
  test("installs and logs in, then opens, and gives the result of the open", async () => {
    const deps = depsWith();

    const result = await new ChainActions(deps).run("install-login-open");

    expect(deps.installAndLogin).toHaveBeenCalledTimes(1);
    expect(deps.open).toHaveBeenCalledTimes(1);
    expect(result).toBe(open);
  });

  test("does not open when the first login fails", async () => {
    const deps = depsWith({
      installAndLogin: vi.fn(async () => {
        throw new Error("the login was refused");
      }),
    });

    await expect(
      new ChainActions(deps).run("install-login-open"),
    ).rejects.toThrow("the login was refused");
    expect(deps.open).not.toHaveBeenCalled();
  });
});

describe("ChainActions: the apply with a wrong name", () => {
  test("applies with the wrong cluster name, so the stack's guard is the thing that answers", async () => {
    const deps = depsWith();

    await new ChainActions(deps).run("apply-wrong-name");

    expect(deps.applyVault).toHaveBeenCalledWith("kore-nonprod");
  });
});

describe("ChainActions: pause, then open", () => {
  test("pauses, then opens, and gives paused when both work", async () => {
    const deps = depsWith();

    const result = await new ChainActions(deps).run("pause-open");

    expect(result).toEqual({ result: "paused", message: "deleted created" });
  });

  test("gives the pause result and does not open when the pause does not pause", async () => {
    const notProved: StepResult = { result: "not proved", message: "no" };
    const deps = depsWith({ pause: vi.fn(async () => notProved) });

    const result = await new ChainActions(deps).run("pause-open");

    expect(result).toBe(notProved);
    expect(deps.open).not.toHaveBeenCalled();
  });

  test("gives the open result when the open after the pause does not open", async () => {
    const failed: StepResult = { result: "not proved", message: "open failed" };
    const deps = depsWith({ open: vi.fn(async () => failed) });

    const result = await new ChainActions(deps).run("pause-open");

    expect(result).toBe(failed);
  });
});

describe("ChainActions: the preparation before the close", () => {
  test("opens, applies openbao-vault with the local name, applies the credential provider, then closes", async () => {
    const calls: string[] = [];
    const deps = depsWith({
      open: vi.fn(async () => {
        calls.push("open");
        return open;
      }),
      applyVault: vi.fn(async (name: string) => {
        calls.push(`vault ${name}`);
        return applied;
      }),
      applyCredential: vi.fn(async () => {
        calls.push("credential");
        return applied;
      }),
      close: vi.fn(async () => {
        calls.push("close");
        return { result: "paused", message: "closed" };
      }),
    });

    const result = await new ChainActions(deps).run("prepare-close");

    expect(calls).toEqual(["open", "vault kore-local", "credential", "close"]);
    expect(result.result).toBe("paused");
  });

  test("gives the close result, so the step expects paused", async () => {
    const deps = depsWith({
      close: vi.fn(async () => ({
        result: "paused",
        message: "names missing",
      })),
    });

    const result = await new ChainActions(deps).run("prepare-close");

    expect(result).toEqual({ result: "paused", message: "names missing" });
  });

  test("does not apply the credential provider or close when openbao-vault is not applied", async () => {
    const refused: StepResult = { result: "refused", message: "guard" };
    const deps = depsWith({ applyVault: vi.fn(async () => refused) });

    const result = await new ChainActions(deps).run("prepare-close");

    expect(result).toBe(refused);
    expect(deps.applyCredential).not.toHaveBeenCalled();
    expect(deps.close).not.toHaveBeenCalled();
  });

  test("does not close when the credential provider is not applied", async () => {
    const refused: StepResult = { result: "refused", message: "guard" };
    const deps = depsWith({ applyCredential: vi.fn(async () => refused) });

    const result = await new ChainActions(deps).run("prepare-close");

    expect(result).toBe(refused);
    expect(deps.close).not.toHaveBeenCalled();
  });

  test("does not prepare when the open fails", async () => {
    const failed: StepResult = { result: "not proved", message: "no open" };
    const deps = depsWith({ open: vi.fn(async () => failed) });

    const result = await new ChainActions(deps).run("prepare-close");

    expect(result).toBe(failed);
    expect(deps.applyVault).not.toHaveBeenCalled();
  });
});

describe("ChainActions: open, then apply the stacks", () => {
  test("does not apply any stack when the open does not open, and gives the result of the open", async () => {
    const notOpened: StepResult = {
      result: "paused",
      message: "the bootstrap account is missing",
    };
    const deps = depsWith({ open: vi.fn(async () => notOpened) });

    const result = await new ChainActions(deps).run("open-apply-stacks");

    expect(result).toBe(notOpened);
    expect(deps.applyVault).not.toHaveBeenCalled();
    expect(deps.applyMadeUp).not.toHaveBeenCalled();
    expect(deps.applySecretsApi).not.toHaveBeenCalled();
  });

  test("opens, applies openbao-vault with the local name, then the made-up role, then secrets-api", async () => {
    const deps = depsWith();

    const result = await new ChainActions(deps).run("open-apply-stacks");

    expect(deps.open).toHaveBeenCalledTimes(1);
    expect(deps.applyVault).toHaveBeenCalledWith("kore-local");
    expect(deps.applyMadeUp).toHaveBeenCalledTimes(1);
    expect(deps.applySecretsApi).toHaveBeenCalledTimes(1);
    expect(deps.applyCredential).not.toHaveBeenCalled();
    expect(result).toEqual({
      result: "applied",
      message: "created applied made-up secrets",
    });
  });

  test("does not apply secrets-api when the made-up role is refused", async () => {
    const refused: StepResult = { result: "refused", message: "guard" };
    const deps = depsWith({ applyMadeUp: vi.fn(async () => refused) });

    const result = await new ChainActions(deps).run("open-apply-stacks");

    expect(result).toBe(refused);
    expect(deps.applySecretsApi).not.toHaveBeenCalled();
  });

  test("does not apply secrets-api when openbao-vault is not applied", async () => {
    const refused: StepResult = { result: "refused", message: "guard" };
    const deps = depsWith({ applyVault: vi.fn(async () => refused) });

    const result = await new ChainActions(deps).run("open-apply-stacks");

    expect(result).toBe(refused);
    expect(deps.applySecretsApi).not.toHaveBeenCalled();
  });

  test("gives the result of secrets-api, so a refused stack stops the chain", async () => {
    const refused: StepResult = { result: "refused", message: "guard" };
    const deps = depsWith({ applySecretsApi: vi.fn(async () => refused) });

    const result = await new ChainActions(deps).run("open-apply-stacks");

    expect(result.result).toBe("refused");
  });
});

describe("ChainActions: the other actions", () => {
  test("gives the restart result from the restart dep", async () => {
    const deps = depsWith();

    const result = await new ChainActions(deps).run("restart");

    expect(result).toEqual({ result: "restarted", message: "back" });
  });

  test("gives the close result from the close dep", async () => {
    const deps = depsWith();

    const result = await new ChainActions(deps).run("close");

    expect(deps.close).toHaveBeenCalledTimes(1);
    expect(result.result).toBe("paused");
  });

  test("refuses an action the chain does not know, and names it", async () => {
    await expect(
      new ChainActions(depsWith()).run("reboot" as never),
    ).rejects.toThrow("No action named reboot is known to the chain");
  });
});

describe("vaultStack", () => {
  test("names the openbao-vault stack and its directory in the repository", () => {
    expect(vaultStack).toEqual({
      name: "openbao-vault",
      directory: "infra/tofu/stacks/openbao-vault",
    });
  });
});
