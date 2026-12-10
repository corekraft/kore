import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { CommandError, type Runner } from "../runtime/index.js";
import { ghcrHost } from "./image-copy-plan.js";
import {
  withSecretsRedacted,
  type RegistryCredential,
} from "./registry-auth.js";
import { forwardAddress } from "./registry-name.js";

export const systemRootsFile = "/etc/ssl/certs/ca-certificates.crt";
const loginHint =
  "the controller has no GHCR read login: run gh auth login on this controller (a by-hand rebuild step, see the recovery kit, item 8)";

export interface GhcrLogin {
  username: string;
  token: string;
}

const notLoggedIn =
  /not logged into any GitHub hosts|no oauth token found|get started with GitHub CLI/;

async function ghRead(runner: Runner, args: string[]): Promise<string> {
  try {
    return (await runner.run("gh", args, { capture: true })).stdout.trim();
  } catch (error) {
    if (
      error instanceof CommandError &&
      notLoggedIn.test(error.result.stderr)
    ) {
      throw new Error(loginHint);
    }
    throw error;
  }
}

export async function ghcrLogin(runner: Runner): Promise<GhcrLogin> {
  const token = await ghRead(runner, ["auth", "token"]);
  return await withSecretsRedacted([token], async () => {
    const username = await ghRead(runner, ["api", "user", "--jq", ".login"]);
    if (!/^[A-Za-z0-9_.-]+$/.test(token) || !/^[A-Za-z0-9-]+$/.test(username)) {
      throw new Error(loginHint);
    }
    return { username, token };
  });
}

function helperScript(server: string, prefix: string): string {
  return `#!/bin/sh
# A docker credential helper for ${server} alone: it answers get for that server,
# from the environment of the copy, and holds nothing for any other server.
if [ "$1" != "get" ]; then
  echo "kore credential helper only supports get" >&2
  exit 1
fi
server=$(cat)
if [ "$server" != "${server}" ]; then
  echo "kore credential helper holds no credential for $server" >&2
  exit 1
fi
printf '{"ServerURL":"%s","Username":"%s","Secret":"%s"}' "$server" "$${prefix}_USERNAME" "$${prefix}_PASSWORD"
`;
}

async function writeCopyFiles(
  directory: string,
  ca: string,
  systemRoots: string | undefined,
): Promise<void> {
  await writeFile(
    join(directory, "config.json"),
    JSON.stringify({
      credHelpers: {
        [ghcrHost]: "kore-ghcr",
        [forwardAddress]: "kore-registry",
      },
    }),
    { mode: 0o600 },
  );
  await writeFile(join(directory, "ca.crt"), ca, { mode: 0o600 });
  await writeFile(
    join(directory, "ca-bundle.pem"),
    systemRoots === undefined ? ca : `${systemRoots.trimEnd()}\n${ca}`,
    {
      mode: 0o600,
    },
  );
  for (const [name, server, prefix] of [
    ["docker-credential-kore-ghcr", ghcrHost, "KORE_GHCR"],
    ["docker-credential-kore-registry", forwardAddress, "KORE_REGISTRY"],
  ] as const) {
    const helper = join(directory, name);
    await writeFile(helper, helperScript(server, prefix), { mode: 0o700 });
    await chmod(helper, 0o700);
  }
}

function childEnvironment(
  directory: string,
  ghcr: GhcrLogin,
  push: RegistryCredential,
): NodeJS.ProcessEnv {
  return {
    ...process.env,
    DOCKER_CONFIG: directory,
    PATH: `${directory}${delimiter}${process.env["PATH"] ?? ""}`,
    SSL_CERT_FILE: join(directory, "ca-bundle.pem"),
    KORE_GHCR_USERNAME: ghcr.username,
    KORE_GHCR_PASSWORD: ghcr.token,
    KORE_REGISTRY_USERNAME: push.username,
    KORE_REGISTRY_PASSWORD: push.password,
  };
}

export interface CopyEnvironment {
  env: NodeJS.ProcessEnv;
  caFile: string;
}

export async function withCopyEnvironment<T>(
  credentials: { ghcr: GhcrLogin; push: RegistryCredential },
  ca: string,
  systemRootsPath: string | undefined,
  action: (environment: CopyEnvironment) => Promise<T>,
): Promise<T> {
  const { ghcr, push } = credentials;
  return await withSecretsRedacted([ghcr.token, push.password], async () => {
    const systemRoots =
      systemRootsPath === undefined
        ? undefined
        : await readFile(systemRootsPath, "utf8");
    const directory = await mkdtemp(join(tmpdir(), "kore-image-copy-"));
    try {
      await writeCopyFiles(directory, ca, systemRoots);
      return await action({
        env: childEnvironment(directory, ghcr, push),
        caFile: join(directory, "ca.crt"),
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
}
