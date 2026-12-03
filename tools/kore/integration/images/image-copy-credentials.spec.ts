import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { copyImages } from "../../src/images/index.js";
import { CommandError, type Runner } from "../../src/runtime/index.js";
import {
  digest,
  FakeWorld,
  forward,
  ghcr,
  owner,
  pushPassword,
  repositoryWith,
  token,
  workspace,
  type Workspace,
} from "./image-copy-support.js";

let repo: Workspace;
const flagsOn = { "registry-tailnet-forward": true, "image-copy": true };

beforeEach(async () => {
  repo = await workspace();
});

afterEach(async () => {
  await repo.remove();
});

interface Seen {
  directory: string;
  files: Record<string, string>;
  helpers: Record<string, unknown>;
}

function inspectDirectory(
  env: NodeJS.ProcessEnv,
  seen: { value?: Seen },
): void {
  const directory = env["DOCKER_CONFIG"] ?? "";
  const files: Record<string, string> = {};
  for (const name of readdirSync(directory)) {
    files[name] = readFileSync(join(directory, name), "utf8");
  }
  const helper = (name: string, server: string): unknown => {
    try {
      return JSON.parse(
        execFileSync(join(directory, name), ["get"], {
          input: server,
          env,
          stdio: ["pipe", "pipe", "pipe"],
        }).toString(),
      ) as unknown;
    } catch {
      return "refused";
    }
  };
  seen.value = {
    directory,
    files,
    helpers: {
      ghcr: helper("docker-credential-kore-ghcr", ghcr),
      ghcrOnRegistry: helper("docker-credential-kore-ghcr", forward),
      registry: helper("docker-credential-kore-registry", forward),
      registryOnGhcr: helper("docker-credential-kore-registry", ghcr),
    },
  };
}

test("the GHCR token and the registry password reach crane only through its environment, and no file in the scratch directory holds either", async () => {
  const seen: { value?: Seen } = {};
  const world = new FakeWorld({
    inspect: (env) => inspectDirectory(env, seen),
  });

  await copyImages({
    repository: repositoryWith(repo.root, flagsOn),
    runner: world.runner,
    dependencies: { isPortOpen: async () => true, report: () => {} },
    platform: "linux",
    systemRoots: repo.systemRoots,
  });

  const crane = world.calls.filter((call) => call.command === "crane");
  const copyEnv = world.calls.find((call) => call.args[0] === "copy")?.env;
  expect(copyEnv?.["KORE_GHCR_PASSWORD"]).toBe(token);
  expect(copyEnv?.["KORE_GHCR_USERNAME"]).toBe(owner);
  expect(copyEnv?.["KORE_REGISTRY_PASSWORD"]).toBe(pushPassword);
  for (const call of [
    ...crane,
    ...world.calls.filter((entry) => entry.command === "cosign"),
  ]) {
    expect(call.args.join(" ")).not.toContain(token);
    expect(call.args.join(" ")).not.toContain(pushPassword);
  }
  const held = Object.values(seen.value?.files ?? {}).join("\n");
  expect(held).not.toContain(token);
  expect(held).not.toContain(pushPassword);
  expect(Object.keys(seen.value?.files ?? {}).sort()).toEqual([
    "ca-bundle.pem",
    "ca.crt",
    "config.json",
    "docker-credential-kore-ghcr",
    "docker-credential-kore-registry",
  ]);
  expect(() => statSync(seen.value?.directory ?? "")).toThrow(/ENOENT/);
});

test("the GHCR helper answers only ghcr.io, the registry helper only the in-cluster address, and the docker config names no secret", async () => {
  const seen: { value?: Seen } = {};
  const world = new FakeWorld({
    inspect: (env) => inspectDirectory(env, seen),
  });

  await copyImages({
    repository: repositoryWith(repo.root, flagsOn),
    runner: world.runner,
    dependencies: { isPortOpen: async () => true, report: () => {} },
    platform: "linux",
    systemRoots: repo.systemRoots,
  });

  expect(seen.value?.helpers).toEqual({
    ghcr: { ServerURL: ghcr, Username: owner, Secret: token },
    ghcrOnRegistry: "refused",
    registry: {
      ServerURL: forward,
      Username: "kore-push",
      Secret: pushPassword,
    },
    registryOnGhcr: "refused",
  });
  expect(JSON.parse(seen.value?.files["config.json"] ?? "{}")).toEqual({
    credHelpers: { [ghcr]: "kore-ghcr", [forward]: "kore-registry" },
  });
});

test("the scratch directory is deleted when the copy fails, so no token outlives a refused copy", async () => {
  const seen: { value?: Seen } = {};
  const destination = `${forward}/corekraft/auth/bff@${digest("b")}`;
  const world = new FakeWorld({
    inspect: (env) => inspectDirectory(env, seen),
    unverified: [destination],
  });

  await expect(
    copyImages({
      repository: repositoryWith(repo.root, flagsOn),
      runner: world.runner,
      dependencies: { isPortOpen: async () => true, report: () => {} },
      platform: "linux",
      systemRoots: repo.systemRoots,
    }),
  ).rejects.toThrow("no trusted signer verifies");

  expect(() => statSync(seen.value?.directory ?? "")).toThrow(/ENOENT/);
});

test("the GHCR token is redacted from a gh user read that fails and echoes it", async () => {
  const world = new FakeWorld();
  const echoing: Runner = {
    run: async (command, args, options) => {
      if (command === "gh" && args[0] === "api") {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: `rate limited for ${token}`,
          code: 1,
        });
      }
      return await world.runner.run(command, args, options);
    },
  };

  const copy = copyImages({
    repository: repositoryWith(repo.root, flagsOn),
    runner: echoing,
    dependencies: { isPortOpen: async () => true, report: () => {} },
    platform: "linux",
    systemRoots: repo.systemRoots,
  });

  const error = await copy.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof Error)) {
    throw new Error("the copy did not fail with an Error");
  }
  expect(error.message).toContain(
    "gh api user --jq .login failed (1): rate limited for [REDACTED]",
  );
  expect(error.message).not.toContain(token);
  expect(error.stack).not.toContain(token);
});
