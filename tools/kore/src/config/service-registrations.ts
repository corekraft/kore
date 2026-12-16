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

export interface ServiceRecord {
  name: string;
  organization: string;
  plan?: string;
}

export const servicePlansPath = "tools/kore/src/config/service-plans.txt";

const planFileName = /^[^/\\]+$/;

function planError(service: string, plan: string): string | undefined {
  if (planFileName.test(plan) && !plan.includes("..")) {
    return undefined;
  }
  return `the plan of ${service} must name a file directly in infra/plans/, with no slash and no "..": ${JSON.stringify(plan)} is not such a file name`;
}

async function servicePlans(root: string): Promise<Map<string, string>> {
  let text: string;
  try {
    text = await readFile(`${root}/${servicePlansPath}`, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return new Map();
    }
    throw error;
  }
  const plans = new Map<string, string>();
  for (const [index, line] of text.split("\n").entries()) {
    if (line.trim() === "") {
      continue;
    }
    const [name, plan, ...extra] = line.trim().split(/\s+/);
    const where = `${servicePlansPath}: line ${index + 1}`;
    if (name === undefined || plan === undefined || extra.length > 0) {
      throw new Error(
        `${where}: a line holds one service name and one plan file name, separated by a space, for example "undercurrent 24-undercurrent-cockpit.md"`,
      );
    }
    const error = planError(name, plan);
    if (error !== undefined) {
      throw new Error(`${where}: ${error}`);
    }
    plans.set(name, plan);
  }
  return plans;
}

interface Registration {
  record: ServiceRecord;
  relative: string;
}

async function registrationRecord(
  root: string,
  relative: string,
): Promise<ServiceRecord> {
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
    spec?: { limits?: unknown; organization?: unknown };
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
  const organization = record.spec?.organization;
  if (typeof organization !== "string" || nameErrors(organization)) {
    throw new Error(
      `${relative}: the Service manifest needs spec.organization, a DNS label naming the organization the Service belongs to`,
    );
  }
  return { name, organization };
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

async function legacyRegistrations(
  root: string,
): Promise<Map<string, Registration>> {
  const owners = new Map<string, Registration>();
  for (const entry of await entriesOf(
    `${root}/${serviceRegistrationsDirectory}`,
    (file) => file.endsWith(".yaml"),
  )) {
    const relative = `${serviceRegistrationsDirectory}/${entry}`;
    const record = await registrationRecord(root, relative);
    const owner = owners.get(record.name);
    if (owner !== undefined) {
      throw new Error(
        `${relative}: the registered Service name ${record.name} is already registered in ${owner.relative}`,
      );
    }
    owners.set(record.name, { record, relative });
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
): Promise<Map<string, Registration>> {
  const directory = environmentServicesDirectory(environment);
  const names = new Map<string, Registration>();
  for (const entry of await entriesOf(`${root}/${directory}`, isSpecFile)) {
    const relative = `${directory}/${entry}`;
    const stem = entry.slice(0, -".json".length);
    const record = await registrationRecord(root, relative);
    if (record.name !== stem) {
      throw new Error(
        `${relative}: metadata.name ${record.name} must equal the file name ${stem}, so the record is named after its file`,
      );
    }
    names.set(record.name, { record, relative });
  }
  return names;
}

export async function loadServiceRecords(
  root: string,
  environment: string,
): Promise<ServiceRecord[]> {
  const registrations = new Map<string, Registration>(
    await legacyRegistrations(root),
  );
  for (const [name, registration] of await environmentRegistrations(
    root,
    environment,
  )) {
    registrations.set(name, registration);
  }
  const plans = await servicePlans(root);
  return [...registrations.values()]
    .map(({ record }) => withPlan(record, plans))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

function withPlan(
  record: ServiceRecord,
  plans: ReadonlyMap<string, string>,
): ServiceRecord {
  const plan = plans.get(record.name);
  return plan === undefined ? record : { ...record, plan };
}

export async function loadServiceRegistrations(
  root: string,
  environment: string,
): Promise<string[]> {
  return (await loadServiceRecords(root, environment)).map(({ name }) => name);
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
  return new Map(
    [...(await legacyRegistrations(root))].map(([name, registration]) => [
      name,
      registration.relative,
    ]),
  );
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
