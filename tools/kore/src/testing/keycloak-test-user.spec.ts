import { beforeEach, describe, expect, it, vi } from "vitest";
import { assertExpectedCluster } from "../cluster/index.js";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { KeycloakTestUsers } from "./keycloak-test-user.js";

vi.mock("../config/index.js", () => ({
  gatewayEntryPort: 443,
  keycloakHostname: vi.fn(() => "keycloak.platform.kore.internal"),
}));

vi.mock("../cluster/index.js", () => ({
  assertExpectedCluster: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const password = "Tq9-pass_w0rd-Zx7";
const repository = {
  environment: { provider: "k3d", kubeContext: "k3d-kore-local" },
} as unknown as Repository;

const adminSecret = JSON.stringify({
  data: {
    username: Buffer.from("kore-admin").toString("base64"),
    password: Buffer.from("admin-secret-value").toString("base64"),
  },
});
const tokenJson = '{"access_token":"tok-123"}';

function replyTo(
  command: string,
  input: string,
  answer: (curlConfig: string) => string,
): string {
  if (command === "kubectl") {
    return adminSecret;
  }
  return input.includes("openid-connect/token") ? tokenJson : answer(input);
}

interface Call {
  command: string;
  args: readonly string[];
  input?: string | undefined;
}

function fakeRunner(answer: (curlConfig: string) => string) {
  const calls: Call[] = [];
  const run = vi.fn(
    async (
      command: string,
      args: readonly string[],
      options?: { input?: string },
    ) => {
      const input = options?.input;
      calls.push({ command, args, input });
      const stdout = replyTo(command, input ?? "", answer);
      return { stdout, stderr: "", code: 0 };
    },
  );
  const curlCalls = () => calls.filter((call) => call.command === "curl");
  return { runner: { run } as unknown as Runner, calls, curlCalls };
}

const created =
  "HTTP/2 201\nlocation: https://keycloak.kore.internal/admin/realms/platform/users/u-42\n\n";

function sentBody(input: string | undefined): Record<string, unknown> {
  const quoted = /^data-binary = (.*)$/m.exec(input ?? "")?.[1];
  if (quoted === undefined) {
    throw new Error("the request carries no body in its curl config");
  }
  return JSON.parse(JSON.parse(quoted) as string) as Record<string, unknown>;
}

describe("the Keycloak test users run on the local profile only", () => {
  it("refuses a provider other than k3d before any runner call, so no admin Secret is read", async () => {
    const { runner, calls } = fakeRunner(() => created);
    const managed = {
      environment: { provider: "managed", kubeContext: "nonprod-context" },
    } as unknown as Repository;
    await expect(KeycloakTestUsers.connect(managed, runner)).rejects.toThrow(
      "This step runs on the local profile only",
    );
    expect(calls).toEqual([]);
    expect(assertExpectedCluster).not.toHaveBeenCalled();
  });

  it("checks the local cluster, then reads the admin Secret and gets a token", async () => {
    const { runner, calls } = fakeRunner(() => created);
    await KeycloakTestUsers.connect(repository, runner);
    expect(assertExpectedCluster).toHaveBeenCalledWith(repository, runner);
    expect(calls.map((call) => call.command)).toEqual(["kubectl", "curl"]);
  });
});

describe("KeycloakTestUsers in the realm it is given", () => {
  it("creates, groups and removes the user in the realm it is given, and sends no admin request to the platform realm", async () => {
    const { runner, curlCalls } = fakeRunner((config) => {
      if (config.includes("group-by-path")) {
        return 'HTTP/2 200\n\n{"id":"g-9","name":"platform-operators"}';
      }
      if (config.includes('request = "PUT"')) {
        return "HTTP/2 204\n\n";
      }
      if (config.includes('request = "DELETE"')) {
        return "HTTP/2 204\n\n";
      }
      return created;
    });
    const users = await KeycloakTestUsers.connect(repository, runner, "golden");
    const id = await users.create("kore-signin-check-a1", password);
    await users.addToOperators(id);
    await users.remove(id);
    const adminRequests = curlCalls()
      .map((call) => call.input ?? "")
      .filter((input) => !input.includes("openid-connect/token"));
    expect(adminRequests).toHaveLength(4);
    expect(
      adminRequests.every((input) => input.includes("/admin/realms/golden/")),
    ).toBe(true);
    expect(
      adminRequests.some((input) => input.includes("/admin/realms/platform/")),
    ).toBe(false);
  });
});

describe("KeycloakTestUsers", () => {
  it("reads the admin password from the Secret and sends it only on curl's stdin", async () => {
    const { runner, calls, curlCalls } = fakeRunner(() => created);
    await KeycloakTestUsers.connect(repository, runner);
    for (const call of calls) {
      expect(call.args.join(" ")).not.toContain("admin-secret-value");
    }
    expect(curlCalls()[0]?.input).toContain("admin-secret-value");
  });

  it("reaches Keycloak at the host the platform-domain helper derives, through the gateway", async () => {
    const { runner, curlCalls } = fakeRunner(() => created);
    await KeycloakTestUsers.connect(repository, runner);
    const token = curlCalls()[0];
    expect(token?.args).toContain(
      "keycloak.platform.kore.internal:443:127.0.0.1",
    );
    expect(token?.input).toContain(
      'url = "https://keycloak.platform.kore.internal/realms/master/protocol/openid-connect/token"',
    );
  });

  it("creates a user with the password in the request body and returns the id from the Location header", async () => {
    const { runner, curlCalls } = fakeRunner(() => created);
    const users = await KeycloakTestUsers.connect(repository, runner);
    expect(await users.create("kore-signin-check-a1", password)).toBe("u-42");
    const create = curlCalls().at(-1);
    expect(create?.args.join(" ")).not.toContain(password);
    expect(create?.input).toContain(password);
    expect(create?.input).toContain("kore-signin-check-a1");
  });

  it("refuses a create Keycloak does not accept, naming the status and never the password", async () => {
    const { runner } = fakeRunner(
      () => 'HTTP/2 409\n\n{"errorMessage":"User exists"}',
    );
    const users = await KeycloakTestUsers.connect(repository, runner);
    const failure = await users
      .create("kore-signin-check-a1", password)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain("HTTP 409");
    expect((failure as Error).message).not.toContain(password);
  });

  it("adds the user to the platform-operators group found by its path under platform", async () => {
    const { runner, curlCalls } = fakeRunner((config) =>
      config.includes("group-by-path/platform/platform-operators")
        ? 'HTTP/2 200\n\n{"id":"g-9","name":"platform-operators"}'
        : "HTTP/2 204\n\n",
    );
    const users = await KeycloakTestUsers.connect(repository, runner);
    await users.addToOperators("u-42");
    const put = curlCalls().at(-1);
    expect(put?.input).toContain(
      "/admin/realms/platform/users/u-42/groups/g-9",
    );
    expect(put?.input).toContain('request = "PUT"');
  });

  it("removes the user with a DELETE and fails loudly when Keycloak refuses it", async () => {
    const { runner, curlCalls } = fakeRunner(() => "HTTP/2 403\n\n");
    const users = await KeycloakTestUsers.connect(repository, runner);
    await expect(users.remove("u-42")).rejects.toThrow("HTTP 403");
    const del = curlCalls().at(-1);
    expect(del?.input).toContain("/admin/realms/platform/users/u-42");
    expect(del?.input).toContain('request = "DELETE"');
  });

  it("treats a test user that is already gone as removed", async () => {
    const { runner, curlCalls } = fakeRunner(() => "HTTP/2 404\n\n");
    const users = await KeycloakTestUsers.connect(repository, runner);
    await expect(users.remove("u-42")).resolves.toBeUndefined();
    expect(curlCalls().at(-1)?.input).toContain('request = "DELETE"');
  });
});

describe("KeycloakTestUsers lookup by username", () => {
  it("finds the id of a test user by its exact username", async () => {
    const { runner, curlCalls } = fakeRunner(
      () => 'HTTP/2 200\n\n[{"id":"u-7","username":"proof-person-ab12"}]',
    );
    const users = await KeycloakTestUsers.connect(repository, runner);
    await expect(users.findIdByUsername("proof-person-ab12")).resolves.toBe(
      "u-7",
    );
    expect(curlCalls().at(-1)?.input).toContain(
      "/admin/realms/platform/users?username=proof-person-ab12&exact=true",
    );
  });

  it("finds no id when no test user has that exact username", async () => {
    const { runner } = fakeRunner(
      () => 'HTTP/2 200\n\n[{"id":"u-8","username":"proof-person-other"}]',
    );
    const users = await KeycloakTestUsers.connect(repository, runner);
    await expect(
      users.findIdByUsername("proof-person-ab12"),
    ).resolves.toBeUndefined();
  });

  it("names the next step when Keycloak refuses the lookup", async () => {
    const { runner } = fakeRunner(() => "HTTP/2 500\n\n");
    const users = await KeycloakTestUsers.connect(repository, runner);
    await expect(users.findIdByUsername("proof-person-ab12")).rejects.toThrow(
      /HTTP 500.*kore platform up.*run the same command again/,
    );
  });
});

describe("KeycloakTestUsers check user", () => {
  it("creates the check user with a verified email, a name, a permanent password and no required actions, so no Keycloak required action can stop sign-in", async () => {
    const { runner, curlCalls } = fakeRunner(() => created);
    const users = await KeycloakTestUsers.connect(repository, runner);
    await users.create("kore-signin-check-a1", password);
    expect(sentBody(curlCalls().at(-1)?.input)).toEqual({
      username: "kore-signin-check-a1",
      enabled: true,
      firstName: "Sign-in",
      lastName: "Check",
      email: "kore-signin-check-a1@example.invalid",
      emailVerified: true,
      requiredActions: [],
      credentials: [{ type: "password", value: password, temporary: false }],
    });
  });
});

describe("KeycloakTestUsers removal with an expired admin token", () => {
  it("retries a removal once with a fresh admin token when Keycloak answers HTTP 401", async () => {
    const issued: string[] = [];
    const run = vi.fn(
      async (
        command: string,
        _args: readonly string[],
        options?: { input?: string },
      ) => {
        const input = options?.input ?? "";
        if (command === "kubectl") {
          return { stdout: adminSecret, stderr: "", code: 0 };
        }
        if (input.includes("openid-connect/token")) {
          const token = `tok-${issued.length + 1}`;
          issued.push(token);
          return { stdout: `{"access_token":"${token}"}`, stderr: "", code: 0 };
        }
        const expired = input.includes("Bearer tok-1");
        return {
          stdout: expired ? "HTTP/2 401\n\n" : "HTTP/2 204\n\n",
          stderr: "",
          code: 0,
        };
      },
    );
    const users = await KeycloakTestUsers.connect(repository, {
      run,
    } as unknown as Runner);
    await expect(users.remove("u-42")).resolves.toBeUndefined();
    const deletes = run.mock.calls.filter(
      ([command, , options]) =>
        command === "curl" && options?.input?.includes('request = "DELETE"'),
    );
    expect(deletes).toHaveLength(2);
    expect(deletes[1]?.[2]?.input).toContain("Bearer tok-2");
    expect(issued).toEqual(["tok-1", "tok-2"]);
  });

  it("fails the removal after one retry when Keycloak still answers HTTP 401", async () => {
    const { runner, curlCalls } = fakeRunner(() => "HTTP/2 401\n\n");
    const users = await KeycloakTestUsers.connect(repository, runner);
    await expect(users.remove("u-42")).rejects.toThrow("HTTP 401");
    const deletes = curlCalls().filter((call) =>
      call.input?.includes('request = "DELETE"'),
    );
    expect(deletes).toHaveLength(2);
  });
});
