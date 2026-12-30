import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { ProofCalls } from "./openbao-local-login-calls.js";
import type { ApplyDeps } from "./openbao-local-chain-apply.js";
import { applyStack } from "./openbao-local-chain-apply.js";
import { loginNamesOf } from "../security/index.js";
import {
  applyCredentialStack,
  applyMadeUpRole,
  applySecretsApi,
  applyVault,
  suborgsOf,
} from "./openbao-local-chain-stacks.js";

vi.mock("./openbao-local-chain-apply.js", () => ({
  applyStack: vi.fn(async () => ({ result: "applied", message: "stack" })),
}));

vi.mock("../security/index.js", () => ({
  loginNamesOf: vi.fn(async () => ({
    roles: [
      "kore-suborgs",
      "kore-credential-provider",
      "secrets-api-acme",
      "secrets-api-proof",
    ],
    policies: [],
  })),
}));

vi.mock("./openbao-local-login-bootstrap.js", () => ({
  bootstrapLogin: vi.fn(async () => ({
    accepted: true,
    token: "bootstrap-token",
    seconds: 900,
  })),
}));

const repository = {
  root: "/repo",
  environment: { name: "local" },
} as unknown as Repository;

function policyOf(suborgs: string[]): string {
  return suborgs
    .map(
      (suborg) =>
        `path "secret/data/kore-workers/${suborg}/+" {\n  capabilities = ["read"]\n}\n`,
    )
    .join("\n");
}

function callsWith(
  kubectl: (verb: string, args: string[]) => Promise<string>,
  policy: string = policyOf(["acme", "globex"]),
): ProofCalls {
  return {
    kubectl: vi.fn(kubectl),
    bao: vi.fn(async () => policy),
  } as unknown as ProofCalls;
}

function depsWith(calls: ProofCalls): ApplyDeps {
  return {
    runner: {} as ApplyDeps["runner"],
    calls,
    root: "/repo",
    stateRoot: "/repo/.kore/openbao-local-chain",
    files: {} as ApplyDeps["files"],
    print: vi.fn(),
  };
}

const made = async () => "";

beforeEach(() => {
  vi.mocked(applyStack).mockClear();
  vi.mocked(applyStack).mockResolvedValue({
    result: "applied",
    message: "stack",
  });
});

describe("suborgsOf", () => {
  test("gives the suborg of each secrets-api role, with its prefix removed", () => {
    expect(
      suborgsOf({
        roles: ["secrets-api-acme", "kore-suborgs", "secrets-api-proof"],
        policies: [],
      }),
    ).toEqual(["acme", "proof"]);
  });

  test("gives no suborgs when no secrets-api role stands", () => {
    expect(suborgsOf({ roles: ["kore-suborgs"], policies: [] })).toEqual([]);
  });

  test.fails(
    "does not read a stand-in role as a suborg (fault, open for the lead, who decides the rights)",
    () => {
      expect(
        suborgsOf({ roles: ["secrets-api-workers-acme"], policies: [] }),
      ).toEqual([]);
    },
  );
});

describe("applySecretsApi: the stand-in log", () => {
  test("logs each secrets-api role it reads as a suborg, and says it proves no right", async () => {
    vi.mocked(loginNamesOf).mockResolvedValueOnce({
      roles: ["secrets-api-workers-acme"],
      policies: [],
    });
    const deps = depsWith(callsWith(made));

    await applySecretsApi(deps, repository);

    expect(deps.print).toHaveBeenCalledWith(
      expect.stringMatching(
        /secrets-api-workers-acme.*stand-in of the name only, and it is not proof of rights/,
      ),
    );
  });
});

describe("applyVault", () => {
  test("applies the openbao-vault stack with the cluster name it is given", async () => {
    await applyVault(depsWith(callsWith(made)), "kore-local");

    expect(applyStack).toHaveBeenCalledWith(expect.anything(), {
      name: "openbao-vault",
      directory: "infra/tofu/stacks/openbao-vault",
      expectedName: "kore-local",
    });
  });
});

describe("applyCredentialStack: the credential account", () => {
  test("makes the namespace and the service account of the credential provider", async () => {
    const calls = callsWith(made);

    await applyCredentialStack(depsWith(calls));

    expect(calls.kubectl).toHaveBeenCalledWith("create namespace", [
      "create",
      "namespace",
      "kore-credential-provider",
    ]);
    expect(calls.kubectl).toHaveBeenCalledWith("create serviceaccount", [
      "create",
      "serviceaccount",
      "credential-provider",
      "--namespace",
      "kore-credential-provider",
    ]);
  });

  test("accepts a namespace or account that already stands", async () => {
    const calls = callsWith(async () => {
      throw new Error("AlreadyExists: the account exists");
    });

    const result = await applyCredentialStack(depsWith(calls));

    expect(result.result).toBe("applied");
  });

  test("names the failure, and applies no stack, when the account cannot be made", async () => {
    const calls = callsWith(async () => {
      throw new Error("forbidden: no rights to create");
    });

    await expect(applyCredentialStack(depsWith(calls))).rejects.toThrow(
      /The ordinary login as the role kore-credential-provider/,
    );
    expect(applyStack).not.toHaveBeenCalled();
  });
});

describe("applyCredentialStack: the stack", () => {
  test("applies the credential provider with the acme and globex suborgs, on the local cluster name", async () => {
    await applyCredentialStack(depsWith(callsWith(made)));

    expect(applyStack).toHaveBeenCalledWith(expect.anything(), {
      name: "credential-provider",
      directory: "infra/tofu/stacks/credential-provider",
      expectedName: "kore-local",
      variables: { suborgs: '["acme","globex"]' },
    });
  });

  test("stops when the stored policy names no suborg, as an empty list would leave it", async () => {
    const calls = callsWith(made, "");

    await expect(applyCredentialStack(depsWith(calls))).rejects.toThrow(
      /names the suborgs \[\], and it must name exactly \["acme","globex"\]/,
    );
    expect(calls.bao).toHaveBeenCalledWith(
      ["policy", "read", "kore-credential-provider"],
      "bootstrap-token",
    );
  });

  test("gives the result of the stack", async () => {
    vi.mocked(applyStack).mockResolvedValueOnce({
      result: "refused",
      message: "guard",
    });

    const result = await applyCredentialStack(depsWith(callsWith(made)));

    expect(result).toEqual({ result: "refused", message: "guard" });
  });
});

describe("applySecretsApi", () => {
  test("applies secrets-api with the suborgs of the names the login reads, and its service account", async () => {
    await applySecretsApi(depsWith(callsWith(made)), repository);

    expect(loginNamesOf).toHaveBeenCalledWith("/repo", repository.environment);
    expect(applyStack).toHaveBeenCalledWith(expect.anything(), {
      name: "secrets-api",
      directory: "infra/tofu/stacks/secrets-api",
      expectedName: "kore-local",
      variables: {
        suborgs: '["acme","proof"]',
        service_account_name: "secrets-api",
        service_account_namespace: "kore-secrets-api",
      },
    });
  });

  test("does not make the credential account, because that is the credential step", async () => {
    const calls = callsWith(made);

    await applySecretsApi(depsWith(calls), repository);

    expect(calls.kubectl).not.toHaveBeenCalled();
  });
});

describe("applyMadeUpRole", () => {
  test("applies the made-up role on the local cluster name, with its value and its two suborgs", async () => {
    await applyMadeUpRole(depsWith(callsWith(made)));

    expect(applyStack).toHaveBeenCalledWith(expect.anything(), {
      name: "made-up-role",
      directory: "infra/tofu/stacks/made-up-role",
      expectedName: "kore-local",
      variables: {
        made_up_value: "made-up-payments",
        suborgs: '["acme","globex"]',
      },
    });
  });

  test("refuses a value that does not start with made-up-, and applies nothing", async () => {
    await expect(
      applyMadeUpRole(depsWith(callsWith(made)), "payments"),
    ).rejects.toThrow(/does not start with made-up-/);
    expect(applyStack).not.toHaveBeenCalled();
  });
});
