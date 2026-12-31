import { describe, expect, test, vi } from "vitest";
import type { RunResult } from "../runtime/index.js";
import { readFirstStart, type ReadCalls } from "./openbao-local-chain-reads.js";
import { loginAccount, loginAudience } from "./openbao-local-login-names.js";
import { madeUpNamespace } from "./openbao-local-chain-made-up.js";
import { madeUpAccount } from "./openbao-made-up-values.js";

const loginToken = "made-up-login-token";
const policy = 'path "sys/auth/bootstrap" {\n  capabilities = ["delete"]\n}\n';
const wayBack = "Way back: mise run secrets-local-chain-way-back";

function accepted(token: string): RunResult {
  const stdout = JSON.stringify({
    auth: { client_token: token, lease_duration: 900 },
  });
  return { code: 0, stdout, stderr: "" };
}

const serviceAccountRefusal =
  "Error writing data to auth/bootstrap/login: Error making API request. * service account name not authorized";

function refusedWith(stderr: string): RunResult {
  return { code: 2, stdout: "", stderr };
}

function refused(): RunResult {
  return refusedWith(serviceAccountRefusal);
}

function revokedTokens(fake: Fake): unknown[] {
  return fake.bao.mock.calls
    .filter(([args]) => args[0] === "token" && args[1] === "revoke")
    .map(([, token]) => token);
}

interface Fake {
  calls: ReadCalls;
  bao: ReturnType<typeof vi.fn>;
  podRun: ReturnType<typeof vi.fn>;
}

function fakeCalls(
  overrides: {
    policyRead?: string | Error;
    revoke?: Error;
    wrongAccount?: RunResult;
  } = {},
): Fake {
  const kubectl = vi.fn(async (_verb: string, args: string[]) =>
    args.includes(madeUpAccount) ? "made-up-other-jwt\n" : "made-up-jwt\n",
  );
  const podRun = vi.fn(async (_script: string, input?: string) => {
    if (input === "made-up-other-jwt") {
      return overrides.wrongAccount ?? refused();
    }
    return accepted(loginToken);
  });
  const bao = vi.fn(async (args: string[]) => {
    if (args[0] === "token" && args[1] === "revoke") {
      if (overrides.revoke) {
        throw overrides.revoke;
      }
      return "";
    }
    if (overrides.policyRead instanceof Error) {
      throw overrides.policyRead;
    }
    return overrides.policyRead ?? policy;
  });
  return { calls: { kubectl, bao, podRun }, bao, podRun };
}

function read(fake: Fake) {
  return readFirstStart({ calls: fake.calls, policyFile: async () => policy });
}

describe("readFirstStart: the three reads after the first start", () => {
  test("gives the read result when the operator login works, the policy reads back equal to the file, and the wrong service account is refused", async () => {
    const fake = fakeCalls();

    const result = await read(fake);

    expect(result.result).toBe("read");
    expect(fake.bao).toHaveBeenCalledWith(
      ["policy", "read", "bootstrap"],
      loginToken,
    );
    expect(fake.podRun).toHaveBeenCalledWith(
      expect.any(String),
      "made-up-other-jwt",
    );
    expect(fake.bao).toHaveBeenLastCalledWith(
      ["token", "revoke", "-self"],
      loginToken,
    );
  });

  test("uses the made-up service account of another namespace for the wrong-account login, with the bound audience", async () => {
    const fake = fakeCalls();

    await read(fake);

    expect(fake.calls.kubectl).toHaveBeenCalledWith(
      "create token",
      expect.arrayContaining([
        madeUpAccount,
        "--namespace",
        madeUpNamespace,
        "--audience",
        loginAudience,
      ]),
    );
    expect(fake.calls.kubectl).toHaveBeenCalledWith(
      "create token",
      expect.arrayContaining([loginAccount]),
    );
  });

  test("refuses the step when the operator login is refused, names the way back, and reads no policy", async () => {
    const fake = fakeCalls();
    fake.podRun.mockResolvedValueOnce(refused());

    await expect(read(fake)).rejects.toThrow(wayBack);
    expect(fake.bao).not.toHaveBeenCalledWith(
      ["policy", "read", "bootstrap"],
      expect.anything(),
    );
  });

  test("refuses the step when the policy read back differs from the policy file, names the way back, and revokes the token", async () => {
    const fake = fakeCalls({ policyRead: 'path "sys/other" {}\n' });

    await expect(read(fake)).rejects.toThrow(/policy.*differs.*file/);
    await expect(read(fake)).rejects.toThrow(wayBack);
    expect(fake.bao).toHaveBeenLastCalledWith(
      ["token", "revoke", "-self"],
      loginToken,
    );
  });

  test("refuses the step when the wrong service account gets a login, and revokes the token", async () => {
    const fake = fakeCalls({
      wrongAccount: accepted("made-up-wrong-login-token"),
    });

    await expect(read(fake)).rejects.toThrow(/service account.*accepted/);
    await expect(read(fake)).rejects.toThrow(wayBack);
    expect(fake.bao).toHaveBeenLastCalledWith(
      ["token", "revoke", "-self"],
      loginToken,
    );
  });
});

describe("readFirstStart: the wrong-account refusal and the store that is down", () => {
  test("reads the refusal 'service account name not authorized' as the result the read wants, and revokes only the operator login token", async () => {
    const fake = fakeCalls({ wrongAccount: refused() });

    const result = await read(fake);

    expect(result.result).toBe("read");
    expect(revokedTokens(fake)).toEqual([loginToken]);
  });

  test("fails the read when the wrong account gets another refusal, and names the refusal it got", async () => {
    const fake = fakeCalls({
      wrongAccount: refusedWith("Error writing data: permission denied"),
    });

    await expect(read(fake)).rejects.toThrow(
      /service account name not authorized/,
    );
    await expect(read(fake)).rejects.toThrow(wayBack);
  });

  test("fails the read when the store is down during the wrong-account login, and revokes only the operator login token", async () => {
    const fake = fakeCalls();
    fake.podRun.mockResolvedValueOnce(accepted(loginToken));
    fake.podRun.mockRejectedValueOnce(
      new Error("dial tcp: connection refused"),
    );

    await expect(read(fake)).rejects.toThrow(/connection refused/);
    expect(revokedTokens(fake)).toEqual([loginToken]);
  });

  test("fails the read when the store is down at the operator login, and revokes no token", async () => {
    const fake = fakeCalls();
    fake.podRun.mockRejectedValueOnce(
      new Error("dial tcp: connection refused"),
    );

    await expect(read(fake)).rejects.toThrow(wayBack);
    expect(revokedTokens(fake)).toEqual([]);
  });
});

describe("readFirstStart: a failure after the login, and the revoke", () => {
  test("keeps the login token out of the error when the policy read fails and the error holds it", async () => {
    const fake = fakeCalls({
      policyRead: new Error(`read failed for ${loginToken}`),
    });

    const error = await read(fake).catch((caught: unknown) => caught);

    expect(String(error)).not.toContain(loginToken);
    expect(String(error)).toContain("<token>");
  });

  test("says the token was not revoked, and names the way back, when the revoke fails after a failed read", async () => {
    const fake = fakeCalls({
      policyRead: 'path "sys/other" {}\n',
      revoke: new Error("revoke refused"),
    });

    await expect(read(fake)).rejects.toThrow(/not revoked/);
    await expect(read(fake)).rejects.toThrow(wayBack);
  });

  test("names the way back when the revoke fails after the reads pass", async () => {
    const fake = fakeCalls({ revoke: new Error("revoke refused") });

    await expect(read(fake)).rejects.toThrow(/not revoked/);
  });
});
