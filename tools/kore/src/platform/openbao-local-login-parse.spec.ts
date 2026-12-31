import { describe, expect, test } from "vitest";
import {
  isUnsealed,
  loginOf,
  parseJson,
  parseLogin,
  plannedChanges,
  recoveryShareList,
  refusalOf,
} from "./openbao-local-login-parse.js";

describe("loginOf", () => {
  test("reads a login that OpenBao refuses for a service account name it does not authorize as a failure, not as a refusal", () => {
    expect(() =>
      loginOf({
        stdout: "",
        stderr:
          "Error writing data to auth/bootstrap/login: Error making API request. * service account name not authorized",
        code: 2,
      }),
    ).toThrow(
      /bao write login failed with exit code 2: .*service account name not authorized/,
    );
  });

  test("reads a login that OpenBao refuses for permission as a refusal, with the line that says why", () => {
    const login = loginOf({
      stdout: "",
      stderr: "* permission denied",
      code: 2,
    });

    expect(login).toEqual({
      accepted: false,
      reason: "* permission denied",
    });
  });

  test("throws the error of a failed command that is not a refusal, such as a sealed server", () => {
    expect(() =>
      loginOf({ stdout: "", stderr: "Vault is sealed", code: 2 }),
    ).toThrow("bao write login failed with exit code 2: Vault is sealed");
  });
});

describe("refusalOf", () => {
  test("reads a permission denied answer of OpenBao as a refusal, and names its line", () => {
    expect(
      refusalOf(
        "Error writing data to auth/bootstrap/login: Error making API request.\n\n* permission denied",
      ),
    ).toEqual({ reason: "* permission denied" });
  });

  test("reads a no handler for route answer of OpenBao as a refusal, and names its line", () => {
    expect(
      refusalOf('Error: no handler for route "auth/bootstrap/login"'),
    ).toEqual({
      reason: 'Error: no handler for route "auth/bootstrap/login"',
    });
  });

  test("reads any other failure, such as a sealed server, as no refusal", () => {
    expect(refusalOf("Vault is sealed")).toBeUndefined();
  });
});

describe("parseJson", () => {
  test("refuses an answer that is not a JSON object", () => {
    expect(() => parseJson("3")).toThrow(
      "an answer of OpenBao is not a JSON object",
    );
    expect(() => parseJson("null")).toThrow(
      "an answer of OpenBao is not a JSON object",
    );
  });
});

describe("parseLogin", () => {
  test("reads the client token and the lease seconds of a login answer", () => {
    const answer = JSON.stringify({
      auth: { client_token: "token-value", lease_duration: 900 },
    });

    expect(parseLogin(answer)).toEqual({
      accepted: true,
      token: "token-value",
      seconds: 900,
    });
  });

  test("refuses a login answer that holds no client token", () => {
    expect(() => parseLogin(JSON.stringify({ auth: {} }))).toThrow(
      "the login answer holds no client token",
    );
  });
});

describe("recoveryShareList", () => {
  test("lists the keys_base64 shares under data of a recovery answer", () => {
    const answer = JSON.stringify({
      request_id: "made-up-request",
      data: { keys_base64: ["a", "b", "c"] },
      warnings: null,
    });

    expect(recoveryShareList(answer)).toEqual(["a", "b", "c"]);
  });

  test("lists the keys under data when keys_base64 is absent", () => {
    expect(
      recoveryShareList(JSON.stringify({ data: { keys: ["a", "b"] } })),
    ).toEqual(["a", "b"]);
  });

  test("refuses a share list at the top level, where OpenBao does not send it", () => {
    expect(() =>
      recoveryShareList(JSON.stringify({ keys_base64: ["a", "b", "c"] })),
    ).toThrow(/sys\/rotate\/recovery\/init/);
  });

  test("refuses an answer with no share list and names the policy to check", () => {
    expect(() => recoveryShareList("{}")).toThrow(
      /sys\/rotate\/recovery\/init/,
    );
  });
});

describe("plannedChanges", () => {
  test("keeps only the changes that do something", () => {
    const plan = JSON.stringify({
      resource_changes: [
        { address: "vault_mount.a", change: { actions: ["no-op"] } },
        { address: "vault_mount.b", change: { actions: ["create"] } },
      ],
    });

    expect(plannedChanges(plan)).toEqual([
      { address: "vault_mount.b", mode: "managed", actions: ["create"] },
    ]);
  });

  test("tells a data source from a managed resource by its mode", () => {
    const plan = JSON.stringify({
      resource_changes: [
        {
          address: "data.vault_generic_secret.target",
          mode: "data",
          change: { actions: ["read"] },
        },
      ],
    });

    expect(plannedChanges(plan)).toEqual([
      {
        address: "data.vault_generic_secret.target",
        mode: "data",
        actions: ["read"],
      },
    ]);
  });

  test("reads a plan with no resource changes as no change", () => {
    expect(plannedChanges("{}")).toEqual([]);
  });
});

describe("isUnsealed", () => {
  test("reads an answer that says unsealed as unsealed", () => {
    expect(isUnsealed('{"sealed":false}')).toBe(true);
  });

  test("reads an answer that says sealed as not unsealed", () => {
    expect(isUnsealed('{"sealed":true}')).toBe(false);
  });

  test("reads an answer that is not JSON as not unsealed", () => {
    expect(isUnsealed("not json")).toBe(false);
  });
});
