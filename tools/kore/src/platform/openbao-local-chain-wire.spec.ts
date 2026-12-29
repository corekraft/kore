import { describe, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { applyStack } from "./openbao-local-chain-apply.js";
import { chainLogin } from "./openbao-local-chain-login.js";
import {
  realChainDeps,
  realCurrentContext,
} from "./openbao-local-chain-wire.js";
import { runLocalLoginProof } from "./openbao-local-login-live.js";
import { restartOpenBao } from "./openbao-local-login-restart.js";

vi.mock("./openbao-local-login-live.js", () => ({
  nodeFiles: {},
  runLocalLoginProof: vi.fn(),
}));

vi.mock("./openbao-local-login-restart.js", () => ({
  restartOpenBao: vi.fn(async () => "pod deleted; opened again by itself"),
}));

vi.mock("./openbao-local-chain-apply.js", () => ({
  applyStack: vi.fn(async () => ({ result: "applied", message: "ok" })),
}));

vi.mock("./openbao-local-chain-login.js", () => ({
  chainLogin: vi.fn(() => ({
    open: async () => ({ result: "open", message: "opened" }),
    pause: async () => ({ result: "paused", message: "paused" }),
    close: async () => ({ result: "removed", message: "removed" }),
  })),
}));

const repository = { name: "local" } as unknown as Repository;

function options(runner: Runner = {} as unknown as Runner) {
  return {
    repository,
    runner,
    root: "/repo",
    stateRoot: "/repo/.kore/openbao-local-chain",
    print: vi.fn(),
  };
}

describe("realChainDeps: the first login", () => {
  test("runs the proof through its first login, and accepts that outcome", async () => {
    vi.mocked(runLocalLoginProof).mockResolvedValueOnce("logged-in");
    const print = vi.fn();

    await realChainDeps({ ...options(), print }).installAndLogin();

    expect(runLocalLoginProof).toHaveBeenCalledWith({
      apply: true,
      print,
      stopAfterLogin: true,
    });
  });

  test("refuses any other outcome of the first login, and names it", async () => {
    vi.mocked(runLocalLoginProof).mockResolvedValueOnce("applied");

    await expect(realChainDeps(options()).installAndLogin()).rejects.toThrow(
      "The first login stopped with the outcome applied, not logged-in.",
    );
  });
});

describe("realChainDeps: the apply", () => {
  test("applies openbao-vault under the cluster name it is given", async () => {
    await realChainDeps(options()).applyVault("kore-nonprod");

    expect(applyStack).toHaveBeenLastCalledWith(
      expect.objectContaining({
        root: "/repo",
        stateRoot: "/repo/.kore/openbao-local-chain",
      }),
      {
        name: "openbao-vault",
        directory: "infra/tofu/stacks/openbao-vault",
        expectedName: "kore-nonprod",
      },
    );
  });
});

describe("realChainDeps: the restart and the login commands", () => {
  test("gives the restart as restarted, with the message of the restart", async () => {
    const result = await realChainDeps(options()).restart();

    expect(restartOpenBao).toHaveBeenCalled();
    expect(result).toEqual({
      result: "restarted",
      message: "pod deleted; opened again by itself",
    });
  });

  test("takes open, pause and close from the login commands of the chain", () => {
    const deps = realChainDeps(options());

    expect(chainLogin).toHaveBeenCalledWith(repository, expect.anything());
    expect(typeof deps.open).toBe("function");
    expect(typeof deps.pause).toBe("function");
    expect(typeof deps.close).toBe("function");
  });
});

describe("realCurrentContext", () => {
  test("gives the current kube context, without its line end", async () => {
    const runner = {
      run: vi.fn(async () => ({
        stdout: "k3d-kore-local\n",
        stderr: "",
        code: 0,
      })),
    } as unknown as Runner;

    expect(await realCurrentContext(runner)).toBe("k3d-kore-local");
    expect(runner.run).toHaveBeenCalledWith(
      "kubectl",
      ["config", "current-context"],
      expect.anything(),
    );
  });
});
