import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { RegistryCredential } from "./registry-auth.js";
import { registryHead, type RegistryHead } from "./registry-https.js";

export interface RegistryClient {
  address: string;
  env: NodeJS.ProcessEnv;
  authorization: string;
  head: (url: string, headers: Record<string, string>) => Promise<RegistryHead>;
  caFile: string;
}

const helperScript = `#!/bin/sh
if [ "$1" != "get" ]; then
  echo "kore-env credential helper only supports get" >&2
  exit 1
fi
server=$(cat)
printf '{"ServerURL":"%s","Username":"%s","Secret":"%s"}' "$server" "$KORE_REGISTRY_USERNAME" "$KORE_REGISTRY_PASSWORD"
`;

export interface RegistryClientOptions {
  onlyAddress?: boolean;
}

export async function withRegistryClient<T>(
  credential: RegistryCredential,
  ca: string,
  action: (client: RegistryClient) => Promise<T>,
  address: string,
  options: RegistryClientOptions = {},
): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), "kore-registry-"));
  try {
    const config = options.onlyAddress
      ? { credHelpers: { [address]: "kore-env" } }
      : { credsStore: "kore-env" };
    await writeFile(join(directory, "config.json"), JSON.stringify(config), {
      mode: 0o600,
    });
    const caFile = join(directory, "ca.crt");
    await writeFile(caFile, ca, { mode: 0o600 });
    const helper = join(directory, "docker-credential-kore-env");
    await writeFile(helper, helperScript, { mode: 0o700 });
    await chmod(helper, 0o700);
    return await action({
      address,
      env: {
        DOCKER_CONFIG: directory,
        PATH: `${directory}${delimiter}${process.env["PATH"] ?? ""}`,
        KORE_REGISTRY_USERNAME: credential.username,
        KORE_REGISTRY_PASSWORD: credential.password,
      },
      head: (url, headers) => registryHead(url, headers, ca),
      caFile,
      authorization: `Basic ${Buffer.from(`${credential.username}:${credential.password}`).toString("base64")}`,
    });
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}
