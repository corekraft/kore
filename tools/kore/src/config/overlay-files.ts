import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { exists } from "./files.js";
import { flagManifestPath } from "./flag-manifest.js";
import { k3sHostEnvironment, k3sPinFile } from "./k3s-pin.js";
import { suborgNames } from "./organization-records.js";
import { registryConsumers } from "./registry-address.js";
import type { Environment, FlagManifest } from "./types.js";

export { loadSopsRecipients } from "./sops-recipients.js";
export { loadApplicationImages } from "./application-image-records.js";
export { loadBackupFacts } from "./backup-facts-load.js";
export { loadOpenBaoSealKeyId } from "./openbao-seal-key.js";
export { loadSandboxEgressHosts } from "./sandbox-egress-load.js";
export { loadSandboxGrants } from "./sandbox-grants-load.js";
export { withBackstageAfterConfig } from "./backstage-after-config.js";
export { withOpenbaoListenerAfterConfig } from "./openbao-listener-after-config.js";
export { gateOverlayMirrorValues } from "./overlay-mirror-values.js";
export { gateOverlayRealDomain } from "./overlay-real-domain.js";

export async function loadSuborgNames(
  root: string,
  environment: Environment,
  catalogNamespaces: readonly string[],
): Promise<string[]> {
  return suborgNames({ root, environment, catalogNamespaces });
}

export async function loadFlagManifest(root: string): Promise<FlagManifest> {
  return loadJSON<FlagManifest>(join(root, flagManifestPath));
}

export async function loadJSON<T>(path: string): Promise<T> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch (error) {
    throw new Error(
      `validate ${path}: files must use JSON-compatible YAML: ${String(error)}`,
    );
  }
}

const k3sVersionLine = /^k3s_version:\s*(\S+)\s*$/m;

export async function loadK3sHostPin(
  root: string,
  environmentName: string,
): Promise<string | undefined> {
  if (environmentName !== k3sHostEnvironment) {
    return undefined;
  }
  const match = k3sVersionLine.exec(
    await readFile(join(root, k3sPinFile), "utf8"),
  );
  if (!match?.[1]) {
    throw new Error(
      `${k3sPinFile} must set k3s_version to the pinned k3s release, for example v1.37.2+k3s1`,
    );
  }
  return match[1];
}

export async function loadImageTrustValues(
  root: string,
  environment: Environment,
): Promise<Record<string, unknown> | undefined> {
  const path = environment.componentValues?.["kore-image-policy"]?.[0];
  if (!path || !(await exists(join(root, path)))) {
    return undefined;
  }
  return loadJSON<Record<string, unknown>>(join(root, path));
}

export async function loadRegistryComponentValues(
  root: string,
  environment: Environment,
): Promise<Record<string, Record<string, unknown>>> {
  const loaded: Record<string, Record<string, unknown>> = {};
  for (const component of registryConsumers) {
    for (const path of environment.componentValues?.[component] ?? []) {
      if (await exists(join(root, path))) {
        loaded[component] = {
          ...loaded[component],
          ...(await loadJSON<Record<string, unknown>>(join(root, path))),
        };
      }
    }
  }
  return loaded;
}
