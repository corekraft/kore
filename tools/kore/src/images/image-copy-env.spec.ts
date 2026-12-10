import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { ghcrLogin, withCopyEnvironment } from "./image-copy-env.js";
import { withSecretsRedacted } from "./registry-auth.js";

vi.mock("node:fs/promises", () => ({
  chmod: vi.fn(),
  mkdtemp: vi.fn(),
  readFile: vi.fn(),
  rm: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock("./registry-auth.js", () => ({
  withSecretsRedacted: vi.fn(
    async (_secrets: readonly string[], operation: () => Promise<unknown>) =>
      await operation(),
  ),
}));
vi.mock("./image-copy-plan.js", () => ({ ghcrHost: "ghcr.io" }));
vi.mock("./registry-name.js", () => ({ forwardAddress: "127.0.0.1:30500" }));

const directory = "/scratch/kore-image-copy-1";
const token = "gho_fixtureToken";
const pushPassword = "pushPassword-0123";
const ca = "-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----\n";

const notLoggedIn =
  "You are not logged into any GitHub hosts. To log in, run: gh auth login";

function gh(
  answers: { token: string; login: string } | "fail",
  failure?: { subcommand: "auth" | "api"; stderr: string },
): Runner {
  return {
    run: async (command, args) => {
      const subcommand = args[0] === "auth" ? "auth" : "api";
      if (answers === "fail") {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: notLoggedIn,
          code: 1,
        });
      }
      if (failure?.subcommand === subcommand) {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: failure.stderr,
          code: 1,
        });
      }
      return {
        stdout: `${subcommand === "auth" ? answers.token : answers.login}\n`,
        stderr: "",
        code: 0,
      };
    },
  };
}

const written = (name: string): string | undefined =>
  vi
    .mocked(writeFile)
    .mock.calls.find(
      (call) => typeof call[0] === "string" && call[0].endsWith(name),
    )?.[1] as string | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(mkdtemp).mockResolvedValue(directory);
  vi.mocked(readFile).mockResolvedValue("SYSTEM-ROOTS\n" as never);
});

test("the GHCR login is the gh token and login, trimmed, read in memory", async () => {
  await expect(
    ghcrLogin(gh({ token: "gho_abc", login: "kore-owner" })),
  ).resolves.toEqual({
    username: "kore-owner",
    token: "gho_abc",
  });
});

test("a gh that fails names the by-hand login step, not the gh error", async () => {
  await expect(ghcrLogin(gh("fail"))).rejects.toThrow(
    "the controller has no GHCR read login: run gh auth login on this controller (a by-hand rebuild step, see the recovery kit, item 8)",
  );
});

test("a gh asking for a first login in its second wording also names the by-hand login step", async () => {
  await expect(
    ghcrLogin(
      gh(
        { token: "gho_abc", login: "kore-owner" },
        {
          subcommand: "api",
          stderr: "To get started with GitHub CLI, please run:  gh auth login",
        },
      ),
    ),
  ).rejects.toThrow("the controller has no GHCR read login");
});

test("a gh token read that fails for another reason names the command and gh's stderr, not the login step", async () => {
  const failing = gh(
    { token: "gho_abc", login: "kore-owner" },
    {
      subcommand: "auth",
      stderr: "failed to read config file: permission denied",
    },
  );

  await expect(ghcrLogin(failing)).rejects.toThrow(
    "gh auth token failed (1): failed to read config file: permission denied",
  );
  await expect(ghcrLogin(failing)).rejects.not.toThrow(
    "run gh auth login on this controller",
  );
});

test("a gh user read that fails for another reason names the command and gh's stderr, not the login step", async () => {
  const failing = gh(
    { token: "gho_abc", login: "kore-owner" },
    {
      subcommand: "api",
      stderr: "error connecting to api.github.com: dial tcp: i/o timeout",
    },
  );

  await expect(ghcrLogin(failing)).rejects.toThrow(
    "gh api user --jq .login failed (1): error connecting to api.github.com: dial tcp: i/o timeout",
  );
  await expect(ghcrLogin(failing)).rejects.not.toThrow(
    "run gh auth login on this controller",
  );
});

test("the gh user read runs inside a redaction of the token, so a failure there cannot echo it", async () => {
  const calls: string[] = [];
  const recording: Runner = {
    run: async (command, args, options) => {
      calls.push(args.join(" "));
      return await gh({ token: "gho_abc", login: "kore-owner" }).run(
        command,
        args,
        options,
      );
    },
  };
  let readBeforeRedaction: string[] = [];
  vi.mocked(withSecretsRedacted).mockImplementationOnce(
    async (_secrets, operation) => {
      readBeforeRedaction = [...calls];
      return await operation();
    },
  );

  await ghcrLogin(recording);

  expect(vi.mocked(withSecretsRedacted)).toHaveBeenCalledWith(
    ["gho_abc"],
    expect.any(Function),
  );
  expect(readBeforeRedaction).toEqual(["auth token"]);
  expect(calls).toEqual(["auth token", "api user --jq .login"]);
});

test("a gh that prints no usable token names the by-hand login step", async () => {
  await expect(
    ghcrLogin(gh({ token: "", login: "kore-owner" })),
  ).rejects.toThrow("the controller has no GHCR read login");
});

test("the docker config names one helper per server and no secret, and the CA bundle joins the system roots with the registry CA", async () => {
  await withCopyEnvironment(
    {
      ghcr: { username: "kore-owner", token },
      push: { username: "kore-push", password: pushPassword },
    },
    ca,
    "/etc/ssl/roots.pem",
    async () => undefined,
  );

  expect(JSON.parse(written("config.json") ?? "")).toEqual({
    credHelpers: { "ghcr.io": "kore-ghcr", "127.0.0.1:30500": "kore-registry" },
  });
  expect(written("ca.crt")).toBe(ca);
  expect(written("ca-bundle.pem")).toBe(`SYSTEM-ROOTS\n${ca}`);
  expect(vi.mocked(readFile)).toHaveBeenCalledWith(
    "/etc/ssl/roots.pem",
    "utf8",
  );
});

test("with no system roots path, the CA bundle is the registry CA alone and no roots file is read", async () => {
  await withCopyEnvironment(
    {
      ghcr: { username: "kore-owner", token },
      push: { username: "kore-push", password: pushPassword },
    },
    ca,
    undefined,
    async () => undefined,
  );

  expect(written("ca-bundle.pem")).toBe(ca);
  expect(vi.mocked(readFile)).not.toHaveBeenCalled();
});

test("each helper answers only its own server and reads its secret from the environment", async () => {
  await withCopyEnvironment(
    {
      ghcr: { username: "kore-owner", token },
      push: { username: "kore-push", password: pushPassword },
    },
    ca,
    "/etc/ssl/roots.pem",
    async () => undefined,
  );

  const ghcrHelper = written("docker-credential-kore-ghcr") ?? "";
  const registryHelper = written("docker-credential-kore-registry") ?? "";
  expect(ghcrHelper).toContain('if [ "$server" != "ghcr.io" ]; then');
  expect(ghcrHelper).toContain('"$KORE_GHCR_USERNAME" "$KORE_GHCR_PASSWORD"');
  expect(registryHelper).toContain(
    'if [ "$server" != "127.0.0.1:30500" ]; then',
  );
  expect(registryHelper).toContain(
    '"$KORE_REGISTRY_USERNAME" "$KORE_REGISTRY_PASSWORD"',
  );
  expect(ghcrHelper).not.toContain(token);
  expect(registryHelper).not.toContain(pushPassword);
  expect(vi.mocked(chmod)).toHaveBeenCalledWith(
    join(directory, "docker-credential-kore-ghcr"),
    0o700,
  );
});

test("the child environment points at the private directory, puts its helpers first on PATH, and carries both logins", async () => {
  let seen: { env: NodeJS.ProcessEnv; caFile: string } | undefined;

  await withCopyEnvironment(
    {
      ghcr: { username: "kore-owner", token },
      push: { username: "kore-push", password: pushPassword },
    },
    ca,
    "/etc/ssl/roots.pem",
    async (environment) => {
      seen = environment;
    },
  );

  expect(seen?.env).toMatchObject({
    DOCKER_CONFIG: directory,
    SSL_CERT_FILE: join(directory, "ca-bundle.pem"),
    KORE_GHCR_USERNAME: "kore-owner",
    KORE_GHCR_PASSWORD: token,
    KORE_REGISTRY_USERNAME: "kore-push",
    KORE_REGISTRY_PASSWORD: pushPassword,
  });
  expect(seen?.env["PATH"]?.startsWith(`${directory}${delimiter}`)).toBe(true);
  expect(seen?.caFile).toBe(join(directory, "ca.crt"));
});

test("the secrets are the ones redacted from any error, and the directory is deleted even when the action fails", async () => {
  await expect(
    withCopyEnvironment(
      {
        ghcr: { username: "kore-owner", token },
        push: { username: "kore-push", password: pushPassword },
      },
      ca,
      "/etc/ssl/roots.pem",
      async () => {
        throw new Error("copy failed");
      },
    ),
  ).rejects.toThrow("copy failed");

  expect(vi.mocked(withSecretsRedacted)).toHaveBeenCalledWith(
    [token, pushPassword],
    expect.any(Function),
  );
  expect(vi.mocked(rm)).toHaveBeenCalledWith(directory, {
    recursive: true,
    force: true,
  });
});
