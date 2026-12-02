import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  formError,
  resolveHostname,
  type ServiceClaim,
} from "./hostname-claims.js";

const specSuffix = ".json";
const releaseSuffix = ".release.json";

export function foreignCertificateName(host: string): string {
  const label = host.replaceAll(".", "-").slice(0, 40).replace(/-$/, "");
  const digest = createHash("sha256").update(host).digest("hex").slice(0, 8);
  return `foreign-${label}-${digest}`;
}

export function foreignCertificateNames(
  services: readonly ServiceClaim[],
  domain: string,
): string[] {
  const names = new Set<string>();
  for (const service of services) {
    if (service.gateway !== "external" || !Array.isArray(service.hostnames)) {
      continue;
    }
    for (const host of service.hostnames) {
      if (typeof host !== "string" || formError(host, "").length > 0) {
        continue;
      }
      const resolved = resolveHostname(host, domain);
      if (resolved.foreign) {
        names.add(resolved.name);
      }
    }
  }
  return [...names].sort();
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function claimOf(
  name: string,
  file: string,
  text: string,
): ServiceClaim | undefined {
  let manifest: unknown;
  try {
    manifest = JSON.parse(text);
  } catch {
    return undefined;
  }
  const spec =
    isRecord(manifest) && isRecord(manifest.spec) ? manifest.spec : {};
  return {
    file,
    name,
    organization: spec.organization,
    gateway: spec.gateway,
    hostnames: spec.hostnames,
  };
}

export async function loadForeignCertificateNames(
  root: string,
  directory: string,
  domain: string,
): Promise<string[]> {
  let entries: string[];
  try {
    entries = await readdir(join(root, directory));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
  const services: ServiceClaim[] = [];
  for (const entry of entries.sort()) {
    if (!entry.endsWith(specSuffix) || entry.endsWith(releaseSuffix)) {
      continue;
    }
    const text = await readFile(join(root, directory, entry), "utf8");
    const claim = claimOf(
      entry.slice(0, -specSuffix.length),
      `${directory}/${entry}`,
      text,
    );
    if (claim !== undefined) {
      services.push(claim);
    }
  }
  return foreignCertificateNames(services, domain);
}
