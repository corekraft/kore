import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { appImageGhcrPullFlag } from "./features.js";
import { organizationsDirectory } from "./organization-records.js";
import {
  environmentRegistrations,
  registrationPaths,
} from "./service-registrations.js";
import { parseRecord } from "./yaml-record.js";

const organizationLabel = /^[a-z0-9]([a-z0-9]|-[a-z0-9])*$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const recordAt = (value: unknown, key: string): Record<string, unknown> => {
  const child = isRecord(value) ? value[key] : undefined;
  return isRecord(child) ? child : {};
};

const isMissing = (error: unknown): boolean =>
  isRecord(error) && error["code"] === "ENOENT";

async function declaredIn(
  root: string,
  environment: unknown,
  organization: string,
): Promise<boolean> {
  if (typeof environment !== "string") {
    return false;
  }
  try {
    await access(
      join(root, organizationsDirectory(environment), `${organization}.json`),
    );
    return true;
  } catch (error) {
    if (isMissing(error)) {
      return false;
    }
    throw error;
  }
}

async function registrationAt(root: string, file: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(join(root, file), "utf8");
  } catch (error) {
    if (isMissing(error)) {
      return undefined;
    }
    throw error;
  }
  return parseRecord(file, text);
}

export async function registrationOrganizationErrors(
  root: string,
): Promise<string[]> {
  const errors: string[] = [];
  for (const file of (await registrationPaths(root)).values()) {
    const service = await registrationAt(root, file);
    if (service === undefined) {
      continue;
    }
    const error = await serviceOrganizationError(root, file, service);
    if (error !== undefined) {
      errors.push(error);
    }
  }
  return errors;
}

export async function serviceOrganizationError(
  root: string,
  file: string,
  service: unknown,
): Promise<string | undefined> {
  const spec = recordAt(service, "spec");
  const environments: unknown[] = Array.isArray(spec["environments"])
    ? spec["environments"]
    : [];
  const organization = spec["organization"];
  if (organization === undefined) {
    return `${file}: spec.organization is required: name platform, or a suborg declared for every environment in spec.environments`;
  }
  if (organization === "platform") {
    return undefined;
  }
  if (
    typeof organization !== "string" ||
    !organizationLabel.test(organization) ||
    environments.length === 0
  ) {
    return notDeclared(file, organization);
  }
  let declared = true;
  for (const environment of environments) {
    declared &&= await declaredIn(root, environment, organization);
  }
  if (declared) {
    return undefined;
  }
  return notDeclared(file, organization);
}

export async function registeredServiceOrganization(
  root: string,
  environment: string,
  service: string,
): Promise<string> {
  const file =
    (await environmentRegistrations(root, environment)).get(service)
      ?.relative ?? (await registrationPaths(root)).get(service);
  if (file === undefined) {
    throw new Error(
      `No registration file for the Service ${service} in ${environment}: add infra/environments/${environment}/services/${service}.json, or infra/services/${service}.yaml, with spec.organization`,
    );
  }
  const organization = recordAt(await registrationAt(root, file), "spec")[
    "organization"
  ];
  if (typeof organization !== "string") {
    throw new Error(
      `${file}: spec.organization is not a string: name the suborg the Service belongs to`,
    );
  }
  return organization;
}

function notDeclared(file: string, organization: unknown): string {
  return `${file}: spec.organization ${JSON.stringify(organization)} is neither platform nor a suborg declared for every environment in spec.environments: set spec.organization to platform, or add infra/environments/<environment>/organizations/<name>.json for every environment in spec.environments`;
}

export interface GhcrPullReleaseFacts {
  environment: string;
  ghcrPull: boolean;
  services: readonly { name: string; file: string }[];
  releaseServices: ReadonlySet<string>;
}

export function ghcrPullReleaseErrors(facts: GhcrPullReleaseFacts): string[] {
  if (!facts.ghcrPull) {
    return [];
  }
  return facts.services
    .filter((service) => !facts.releaseServices.has(service.name))
    .map(
      (service) =>
        `${service.file}: ${appImageGhcrPullFlag} is on, so ${service.name} must have infra/environments/${facts.environment}/services/${service.name}.release.json naming the digest of each component; publish the release, or turn ${appImageGhcrPullFlag} off`,
    );
}
