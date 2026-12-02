import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { RegistryCredential } from "./registry-auth.js";
import { registryHead, type RegistryHead } from "./registry-https.js";

// ADR: 0034

export interface RegistryClient {
  /** The host[:port] host-side callers dial: the registry's name, or the tailnet forward (ADR 0143). */
  address: string;
  /**
   * Variables to overlay on a child's environment (`{...base, ...client.env}`);
   * they hold the only copy of the secret.
   */
  env: NodeJS.ProcessEnv;
  /** Basic Authorization header for in-process registry requests. */
  authorization: string;
  /** HEAD over HTTPS, verified against the registry CA (ADR 0058). */
  head: (url: string, headers: Record<string, string>) => Promise<RegistryHead>;
  /** A temporary file holding the CA, for `--registry-cacert`. */
  caFile: string;
}

// The helper only answers `get`, from the child's environment. go-containerregistry
// (cosign) resolves it through the Docker config's credsStore, so the config
// file and this script hold no secret.
const helperScript = `#!/bin/sh
if [ "$1" != "get" ]; then
  echo "kore-env credential helper only supports get" >&2
  exit 1
fi
server=$(cat)
printf '{"ServerURL":"%s","Username":"%s","Secret":"%s"}' "$server" "$KORE_REGISTRY_USERNAME" "$KORE_REGISTRY_PASSWORD"
`;

/**
 * Gives a registry client the credential without a file or an argument. The
 * generated passwords are base64url, so the helper needs no JSON escaping.
 */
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
    // Public certificate: a file is safe, and it is deleted with the directory.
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
