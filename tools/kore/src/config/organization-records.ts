import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { suborgInternalZoneErrors } from "./internal-zone.js";
import { acmeDns01Flag, featureEnabled } from "./features.js";
import { platformClaimErrors } from "./platform-claims.js";
import { platformPlan } from "./platform-domain.js";
import {
  reservedNameErrors,
  reservedSuborgNames,
  secretStoreNameErrors,
  suborgDefaultZone,
  suborgSecretStoreOn,
} from "./suborg-names.js";
import type { Environment } from "./types.js";

const platformOrganization = "platform";
const nonRootParent = `spec.parent: must be "${platformOrganization}", the tenant root`;

export const organizationsDirectory = (environment: string): string =>
  `infra/environments/${environment}/organizations`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export interface OrganizationRecordInput {
  file: string;
  stem: string;
  manifest: unknown;
  suborgs: ReadonlySet<string>;
  reserved: ReadonlySet<string>;
  secretStore?: boolean | undefined;
}

function identityErrors(
  file: string,
  stem: string,
  manifest: Record<string, unknown>,
): string[] {
  if (manifest.kind !== "Organization") {
    const hint =
      manifest.kind === "Service"
        ? "; a Service belongs in the services directory"
        : "";
    return [
      `${file}.kind: must be Organization, the kind of a suborg record${hint}`,
    ];
  }
  const name = isRecord(manifest.metadata) ? manifest.metadata.name : undefined;
  if (name === platformOrganization) {
    return [
      `${file}: the platform organization is defined by the platform chart, not an overlay; this directory holds suborgs only`,
    ];
  }
  if (name !== stem) {
    return [
      `${file}: metadata.name "${String(name)}" must equal the file name "${stem}" without .json; rename the file or the name`,
    ];
  }
  return [];
}

export function organizationRecordErrors(
  input: OrganizationRecordInput,
): string[] {
  const { file, stem, manifest, suborgs, reserved } = input;
  if (!isRecord(manifest)) {
    return [
      `${file}: the record must be an Organization object with apiVersion, kind and metadata.name`,
    ];
  }
  const identity = identityErrors(file, stem, manifest);
  if (identity.length > 0) {
    return identity;
  }
  const metadata = isRecord(manifest.metadata) ? manifest.metadata : {};
  const name = String(metadata.name);
  const spec = isRecord(manifest.spec) ? manifest.spec : {};
  const parent = typeof spec.parent === "string" ? spec.parent : undefined;
  const claim = platformClaimErrors([manifest]).map((error) =>
    error.replace(/^claims\[0\]/, file),
  );
  const depthTwo =
    parent !== undefined &&
    parent !== platformOrganization &&
    suborgs.has(parent);
  const errors = depthTwo
    ? claim.filter((error) => !error.includes(nonRootParent))
    : claim;
  if (depthTwo) {
    errors.push(
      `${file}.spec.parent: "${parent}" is a suborg, so this suborg would sit at depth two; v1 allows one level below platform, so set it to "${platformOrganization}"`,
    );
  }
  errors.push(...reservedNameErrors(name, file, reserved));
  if (input.secretStore === true) {
    errors.push(...secretStoreNameErrors(name, file));
  }
  return errors;
}

export interface OrganizationRecordCheck {
  root: string;
  environment: Environment;
  catalogNamespaces: readonly string[];
  env?: NodeJS.ProcessEnv | undefined;
}

export interface OrganizationSummary {
  name: string;
  zone: string;
}

export interface OrganizationRecordReport {
  errors: string[];
  organizations: OrganizationSummary[];
}

async function recordFiles(
  absolute: string,
  relative: string,
  errors: string[],
): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  let entries: string[];
  try {
    entries = await readdir(absolute);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return files;
    }
    throw error;
  }
  for (const entry of entries.sort()) {
    if (entry.startsWith(".")) {
      continue;
    }
    if (!entry.endsWith(".json")) {
      errors.push(
        `${relative}/${entry}: the organizations directory holds <suborg>.json files only`,
      );
      continue;
    }
    files.set(entry.slice(0, -".json".length), `${relative}/${entry}`);
  }
  return files;
}

async function parseRecord(
  root: string,
  file: string,
  errors: string[],
): Promise<unknown> {
  const text = await readFile(join(root, file), "utf8");
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    errors.push(
      `${file}: the record must be strict JSON (JSON-compatible YAML): ${String(error)}`,
    );
    return undefined;
  }
}

export async function checkOrganizationRecords(
  check: OrganizationRecordCheck,
): Promise<OrganizationRecordReport> {
  const directory = organizationsDirectory(check.environment.name);
  const errors: string[] = [];
  const files = await recordFiles(
    join(check.root, directory),
    directory,
    errors,
  );
  const parsed = new Map<string, { file: string; manifest: unknown }>();
  for (const [stem, file] of files) {
    parsed.set(stem, {
      file,
      manifest: await parseRecord(check.root, file, errors),
    });
  }
  const reserved = reservedSuborgNames(check.catalogNamespaces);
  const suborgs = new Set(files.keys());
  const secretStore = suborgSecretStoreOn(check.environment);
  const organizations: OrganizationSummary[] = [];
  for (const [stem, record] of parsed) {
    if (record.manifest === undefined) {
      continue;
    }
    const recordErrors = organizationRecordErrors({
      file: record.file,
      stem,
      manifest: record.manifest,
      suborgs,
      reserved,
      secretStore,
    });
    errors.push(...recordErrors);
    errors.push(
      ...suborgInternalZoneErrors({
        environment: check.environment,
        env: check.env,
        file: record.file,
        organization: stem,
        manifest: record.manifest,
      }),
    );
    if (recordErrors.length === 0) {
      organizations.push({
        name: stem,
        zone: suborgDefaultZone(
          stem,
          platformPlan(check.environment, check.env).domain,
        ),
      });
    }
  }
  return { errors: [...new Set(errors)], organizations };
}

export async function suborgNames(
  check: OrganizationRecordCheck,
): Promise<string[]> {
  const report = await checkOrganizationRecords(check);
  const names = report.organizations.map((organization) => organization.name);
  if (!featureEnabled(check.environment, acmeDns01Flag)) {
    return names;
  }
  const sandboxes = new Set(
    (await suborgRecords(check.root, check.environment))
      .filter((record) => record.sandbox)
      .map((record) => record.name),
  );
  return names.filter((name) => !sandboxes.has(name));
}

function parsedOrUndefined(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
}

async function isSandbox(absolute: string): Promise<boolean> {
  const manifest = parsedOrUndefined(await readFile(absolute, "utf8"));
  return (
    isRecord(manifest) &&
    isRecord(manifest.spec) &&
    manifest.spec.sandbox === true
  );
}

export async function suborgRecords(root: string, environment: Environment) {
  const directory = organizationsDirectory(environment.name);
  const files = await recordFiles(join(root, directory), directory, []);
  return Promise.all(
    [...files].map(async ([name, file]) => ({
      name,
      file,
      sandbox: await isSandbox(join(root, file)),
    })),
  );
}
