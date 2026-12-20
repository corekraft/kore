import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import type { Repository } from "../../../src/config/index.js";
import { loginCommand, type LoginDeps } from "../../../src/cli/index.js";
import { parseArgs } from "../../../src/cli/index.js";
import type { CommandContext } from "../../../src/cli/index.js";
import type { GrantHttp, JsonReply } from "../../../src/cli/index.js";

const issuer = "https://identity.example/realms/kore";
const repositoryRoot = new URL("../../../../../", import.meta.url);
const tokenValue = ["contract", "stub", "token", "value"].join("-");
const secretCanary = ["canary", "client", "secret", "value"].join("-");

function recordingProvider(): GrantHttp & {
  forms: Record<string, string>[];
} {
  const forms: Record<string, string>[] = [];
  return {
    forms,
    get: async (): Promise<JsonReply> => ({
      status: 200,
      body: {
        device_authorization_endpoint: `${issuer}/auth/device`,
        token_endpoint: `${issuer}/token`,
      },
    }),
    postForm: async (url, form): Promise<JsonReply> => {
      forms.push(form);
      if (url.endsWith("/auth/device")) {
        return {
          status: 200,
          body: {
            device_code: "device-secret-code",
            user_code: "ABCD-EFGH",
            verification_uri: `${issuer}/device`,
            expires_in: 60,
            interval: 5,
          },
        };
      }
      return {
        status: 200,
        body: { access_token: tokenValue, expires_in: 300 },
      };
    },
  };
}

function deps(http: GrantHttp): LoginDeps {
  return {
    http,
    now: () => 0,
    sleep: async () => undefined,
    announce: () => undefined,
  };
}

function loginContext(): CommandContext {
  const repository = {
    environment: { name: "local", features: { "kore-login": true } },
  } as unknown as Repository;
  return {
    command: "login",
    action: undefined,
    parsed: parseArgs(["--issuer", issuer]),
    repository,
    environmentName: "local",
    runner: {} as CommandContext["runner"],
    json: false,
    mutate: async () => 0,
  } as CommandContext;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("the login sends no client secret, even when one sits in the environment", async () => {
  vi.stubEnv("KORE_CLIENT_SECRET", secretCanary);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  const provider = recordingProvider();
  await loginCommand(loginContext(), deps(provider));
  for (const form of provider.forms) {
    expect(Object.keys(form)).not.toContain("client_secret");
    expect(Object.values(form)).not.toContain(secretCanary);
  }
});

test("the login code reads no environment variable and no file", () => {
  for (const file of [
    "../../../src/cli/commands-product.ts",
    "../../../src/cli/login-device-grant.ts",
  ]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    expect(source).not.toContain("process.env");
    expect(source).not.toContain("readFile");
  }
});

test("no file of the repository holds the token after a login", async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  await loginCommand(loginContext(), deps(recordingProvider()));
  let found = "";
  try {
    found = execFileSync(
      "git",
      ["grep", "--untracked", "-l", "-F", tokenValue],
      { cwd: fileURLToPath(repositoryRoot), encoding: "utf8" },
    );
  } catch (error) {
    if ((error as { status?: number }).status !== 1) {
      throw error;
    }
  }
  expect(found).toBe("");
});
