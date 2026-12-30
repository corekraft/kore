import { afterEach, describe, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import type { ProofCalls } from "./openbao-local-login-calls.js";
import {
  forwardedAddress,
  httpPost,
  madeUpAudience,
  madeUpNamespace,
  writeMadeUpStep,
} from "./openbao-local-chain-made-up.js";
import {
  madeUpAccount,
  type OpenBaoAnswer,
  type OpenBaoPost,
} from "./openbao-made-up-values.js";
import {
  proofContext,
  proofNamespace,
  proofService,
  vaultPort,
} from "./openbao-local-login-names.js";

vi.mock("./openbao-local-login-stack.js", () => ({
  portListens: vi.fn(async () => false),
  waitForPort: vi.fn(async () => undefined),
}));

const jwt = ["made", "up", "service-account-token"].join(".");
const clientToken = ["made", "up", "client-token"].join("-");
const acmePath = "kore-workers/acme/made-up-payments";
const globexPath = "kore-workers/globex/made-up-payments";
const address = "http://127.0.0.1:8200";

function answer(status: number, body: unknown = {}): OpenBaoAnswer {
  return { status, body };
}

function serverWhere(refused: string[] = []): OpenBaoPost {
  return vi.fn(async (path: string, _body: unknown, token?: string) => {
    if (token === undefined) {
      return answer(200, { auth: { client_token: clientToken } });
    }
    const written = path.replace("secret/data/", "");
    return refused.includes(written)
      ? answer(400, { errors: ["check-and-set parameter did not match"] })
      : answer(200, {});
  });
}

function callsWith(
  kubectl: (verb: string, args: string[]) => Promise<string>,
): ProofCalls {
  return { kubectl: vi.fn(kubectl) } as unknown as ProofCalls;
}

function tokenCalls(): ProofCalls {
  return callsWith(async (verb) => (verb === "create token" ? `${jwt}\n` : ""));
}

function stepDeps(calls: ProofCalls, post: OpenBaoPost) {
  return {
    calls,
    withAddress: async <T>(use: (address: string) => Promise<T>) =>
      use(address),
    postAt: () => post,
    print: vi.fn(),
  };
}

describe("writeMadeUpStep: the token of the made-up-payments account", () => {
  test("takes the token of the made-up-payments account for the audience openbao", async () => {
    const calls = tokenCalls();

    await writeMadeUpStep(stepDeps(calls, serverWhere()));

    expect(calls.kubectl).toHaveBeenCalledWith("create token", [
      "create",
      "token",
      madeUpAccount,
      "--namespace",
      madeUpNamespace,
      "--audience",
      madeUpAudience,
    ]);
    expect(madeUpAudience).toBe("openbao");
  });

  test("refuses an empty token before any write, and names the account", async () => {
    const post = serverWhere();
    const calls = callsWith(async () => "\n");

    await expect(writeMadeUpStep(stepDeps(calls, post))).rejects.toThrow(
      `No token came back for the account ${madeUpAccount}`,
    );
    expect(post).not.toHaveBeenCalled();
  });

  test("creates the namespace and the account first, and tolerates that they already exist", async () => {
    const calls = callsWith(async (verb) => {
      if (verb === "create namespace") {
        throw new Error(
          'create namespace failed with exit code 1: Error from server (AlreadyExists): namespaces "kore-made-up" already exists',
        );
      }
      return verb === "create token" ? `${jwt}\n` : "";
    });

    const result = await writeMadeUpStep(stepDeps(calls, serverWhere()));

    expect(result.result).toBe("written");
    expect(calls.kubectl).toHaveBeenCalledWith("create serviceaccount", [
      "create",
      "serviceaccount",
      madeUpAccount,
      "--namespace",
      madeUpNamespace,
    ]);
  });

  test("stops with the reason when the account cannot be created, and writes nothing", async () => {
    const post = serverWhere();
    const calls = callsWith(async (verb) => {
      if (verb === "create serviceaccount") {
        throw new Error(
          "create serviceaccount failed with exit code 1: forbidden",
        );
      }
      return jwt;
    });

    await expect(writeMadeUpStep(stepDeps(calls, post))).rejects.toThrow(
      `needs the namespace ${madeUpNamespace} and its service account ${madeUpAccount}`,
    );
    expect(post).not.toHaveBeenCalled();
  });
});

describe("writeMadeUpStep: the result the chain reads", () => {
  test("writes both made-up values and gives written, naming each path", async () => {
    const result = await writeMadeUpStep(stepDeps(tokenCalls(), serverWhere()));

    expect(result.result).toBe("written");
    expect(result.message).toContain(`${acmePath}: written`);
    expect(result.message).toContain(`${globexPath}: written`);
  });

  test("gives refused and names the path that OpenBao refused, so the chain stops", async () => {
    const result = await writeMadeUpStep(
      stepDeps(tokenCalls(), serverWhere([globexPath])),
    );

    expect(result.result).toBe("refused");
    expect(result.message).toContain(`${globexPath}: refused: status 400`);
    expect(result.message).toContain(`${acmePath}: written`);
  });

  test("gives refused and names the path when the login as the account is refused", async () => {
    const post: OpenBaoPost = vi.fn(async () => answer(403, {}));

    const result = await writeMadeUpStep(stepDeps(tokenCalls(), post));

    expect(result.result).toBe("refused");
    expect(result.message).toContain(
      `${acmePath}: refused: the login as ${madeUpAccount} returned status 403`,
    );
  });
});

describe("writeMadeUpStep: the paths the record of the run shows", () => {
  function written(paths: string[] = []) {
    const stored = new Set(paths);
    return {
      has: (path: string) => stored.has(path),
      mark: async (path: string) => {
        stored.add(path);
      },
    };
  }

  test("writes only the path the record does not show, and names the recorded path as already written", async () => {
    const result = await writeMadeUpStep({
      ...stepDeps(tokenCalls(), serverWhere([acmePath])),
      written: written([acmePath]),
    });

    expect(result.result).toBe("written");
    expect(result.message).toContain(`${acmePath}: already written: `);
    expect(result.message).toContain(`${globexPath}: written`);
  });

  test("gives refused with the way-back text when a path the record does not show is refused", async () => {
    const result = await writeMadeUpStep({
      ...stepDeps(tokenCalls(), serverWhere([acmePath])),
      written: written(),
    });

    expect(result.result).toBe("refused");
    expect(result.message).toContain(
      "Run mise run secrets-local-chain-way-back, then start the chain new.",
    );
  });
});

describe("writeMadeUpStep: a path the kept list does not hold", () => {
  test("stops the step when OpenBao refuses a path the kept list does not hold, and names the way back", async () => {
    const kept = new Set([acmePath]);
    const result = await writeMadeUpStep({
      ...stepDeps(tokenCalls(), serverWhere([globexPath])),
      written: {
        has: (path: string) => kept.has(path),
        mark: async () => undefined,
      },
    });

    expect(result.result).toBe("refused");
    expect(result.message).toContain(`${globexPath}: refused: status 400`);
    expect(result.message).toContain(
      "Run mise run secrets-local-chain-way-back, then start the chain new.",
    );
  });
});

describe("httpPost: the OpenBao call of the made-up write", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("sends the login with no token, and the write with the client token in its header", async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify({ auth: { client_token: clientToken } }), {
          status: 200,
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const post = httpPost(address);

    const login = await post("auth/kubernetes/login", {
      role: madeUpAccount,
      jwt,
    });
    await post(
      `secret/data/${acmePath}`,
      { data: { value: "made-up-a" } },
      clientToken,
    );

    expect(login).toEqual({
      status: 200,
      body: { auth: { client_token: clientToken } },
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `${address}/v1/auth/kubernetes/login`,
    );
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      headers: { "X-Vault-Token": clientToken },
    });
  });

  test("names the path and the address when the connection fails, and holds no token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );

    await expect(
      httpPost(address)(`secret/data/${acmePath}`, {}, clientToken),
    ).rejects.toThrow(
      `The write to secret/data/${acmePath} at ${address} failed`,
    );
    await expect(
      httpPost(address)(`secret/data/${acmePath}`, {}, clientToken),
    ).rejects.not.toThrow(clientToken);
  });
});

describe("forwardedAddress: the OpenBao port for the write", () => {
  test("forwards the OpenBao service for the call, then stops the forward", async () => {
    let signal: AbortSignal | undefined;
    const run = vi.fn(
      (
        _command: string,
        _args: string[],
        options?: { signal?: AbortSignal },
      ) => {
        signal = options?.signal;
        return new Promise<never>((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new Error("aborted")));
        });
      },
    );
    const runner = { run } as unknown as Runner;

    const seen = await forwardedAddress(runner)(async (where) => where);

    expect(seen).toBe(`http://127.0.0.1:${vaultPort}`);
    expect(run).toHaveBeenCalledWith(
      "kubectl",
      [
        "--context",
        proofContext,
        "port-forward",
        "--namespace",
        proofNamespace,
        `service/${proofService}`,
        `${vaultPort}:8200`,
      ],
      expect.objectContaining({ capture: true }),
    );
    expect(signal?.aborted).toBe(true);
  });
});
