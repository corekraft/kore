import { readdir, readFile } from "node:fs/promises";
import { loadForeignCertificateNames } from "./foreign-certificates.js";
import {
  acmeDns01Flag,
  externalGatewayFlag,
  featureEnabled,
  platformPortalFlag,
} from "./features.js";
import { platformPlan } from "./platform-domain.js";
import type { Environment } from "./types.js";

export const serviceRegistrationsDirectory = "infra/services";

const environmentServicesDirectory = (environment: string): string =>
  `infra/environments/${environment}/services`;

const serviceObservabilityComponent = "kore-service-observability";

const dnsLabel = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;
const maxNameLength = 61;

function nameErrors(name: string): string | undefined {
  if (
    name.length > maxNameLength ||
    !dnsLabel.test(name) ||
    name.includes("--")
  ) {
    return `the registered Service name ${name} must be a DNS label of ${maxNameLength} characters or fewer, lowercase letters, digits and single hyphens`;
  }
  return undefined;
}

async function registrationName(
  root: string,
  relative: string,
): Promise<string> {
  let manifest: unknown;
  try {
    manifest = JSON.parse(await readFile(`${root}/${relative}`, "utf8"));
  } catch (error) {
    throw new Error(
      `${relative}: registrations must use JSON-compatible YAML: ${String(error)}`,
    );
  }
  const record = (
    typeof manifest === "object" && manifest !== null ? manifest : {}
  ) as {
    kind?: unknown;
    metadata?: { name?: unknown };
    limits?: unknown;
    spec?: { limits?: unknown };
  };
  if (record.kind !== "Service") {
    throw new Error(
      `${relative}: a registration must be a Service manifest (kind Service)`,
    );
  }
  if (record.limits !== undefined || record.spec?.limits !== undefined) {
    throw new Error(
      `${relative}: a limits field is platform-owned: the external Gateway's limits are set by the platform in the environment overlay, so a service record cannot tune, lower or raise them (ADR 0160)`,
    );
  }
  const name = record.metadata?.name;
  if (typeof name !== "string") {
    throw new Error(
      `${relative}: the Service manifest needs metadata.name, a DNS label`,
    );
  }
  const error = nameErrors(name);
  if (error !== undefined) {
    throw new Error(`${relative}: ${error}`);
  }
  return name;
}

async function entriesOf(
  directory: string,
  keep: (entry: string) => boolean,
): Promise<string[]> {
  try {
    return (await readdir(directory)).filter(keep).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function legacyRegistrations(root: string): Promise<Map<string, string>> {
  const owners = new Map<string, string>();
  for (const entry of await entriesOf(
    `${root}/${serviceRegistrationsDirectory}`,
    (file) => file.endsWith(".yaml"),
  )) {
    const relative = `${serviceRegistrationsDirectory}/${entry}`;
    const name = await registrationName(root, relative);
    const owner = owners.get(name);
    if (owner !== undefined) {
      throw new Error(
        `${relative}: the registered Service name ${name} is already registered in ${owner}`,
      );
    }
    owners.set(name, relative);
  }
  return owners;
}

const isSpecFile = (entry: string): boolean =>
  !entry.startsWith(".") &&
  entry.endsWith(".json") &&
  !entry.endsWith(".release.json");

export async function environmentRegistrations(
  root: string,
  environment: string,
): Promise<Map<string, string>> {
  const directory = environmentServicesDirectory(environment);
  const names = new Map<string, string>();
  for (const entry of await entriesOf(`${root}/${directory}`, isSpecFile)) {
    const relative = `${directory}/${entry}`;
    const stem = entry.slice(0, -".json".length);
    const name = await registrationName(root, relative);
    if (name !== stem) {
      throw new Error(
        `${relative}: metadata.name ${name} must equal the file name ${stem}, so the record is named after its file`,
      );
    }
    names.set(name, relative);
  }
  return names;
}

export async function loadServiceRegistrations(
  root: string,
  environment: string,
): Promise<string[]> {
  const names = new Set<string>([
    ...(await legacyRegistrations(root)).keys(),
    ...(await environmentRegistrations(root, environment)).keys(),
  ]);
  return [...names].sort();
}

export async function loadForeignNames(
  root: string,
  environment: Environment,
): Promise<string[]> {
  if (
    !featureEnabled(environment, acmeDns01Flag) ||
    !featureEnabled(environment, externalGatewayFlag)
  ) {
    return [];
  }
  return loadForeignCertificateNames(
    root,
    environmentServicesDirectory(environment.name),
    platformPlan(environment, process.env).domain,
  );
}

export async function registrationPaths(
  root: string,
): Promise<Map<string, string>> {
  return legacyRegistrations(root);
}

export function registeredServiceHelmArgs(
  environment: Pick<Environment, "features">,
  component: string,
  names: readonly string[],
): string[] {
  if (
    component !== serviceObservabilityComponent ||
    !featureEnabled(environment, platformPortalFlag)
  ) {
    return [];
  }
  return ["--set-json", `services=${JSON.stringify(names)}`];
}
