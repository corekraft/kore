import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import {
  componentCrossErrors,
  duplicateNameErrors,
  rejectedDigestErrors,
  releaseFileErrors,
  specFileErrors,
  type NameEntry,
} from "./app-record-rules.js";
import {
  immutabilityReport,
  type ImmutabilityRecord,
} from "./app-record-base.js";
import { hostnameFileErrors, type HostnameCheck } from "./hostname-check.js";
import { registrationPaths } from "./service-registrations.js";
import type { SchemaNode } from "./schema-subset.js";

export const serviceXrdPath =
  "infra/charts/platform-apis/templates/service-xrd.yaml";
export const serviceReleaseSchemaPath =
  "infra/catalog/schemas/service-release.schema.json";

export interface AppRecordCheck {
  root: string;
  environment: string;
  runner: Runner;
  yqVersion: string;
  recordBase?: string | undefined;
  hostnames?: HostnameCheck | undefined;
  backupTarget?: boolean | undefined;
  backupKind?: "interim" | "off-host" | undefined;
}

export interface AppRecordReport {
  errors: string[];
  warnings: string[];
}

interface ParsedRecord {
  file: string;
  manifest: unknown;
}

interface RecordFiles {
  specs: Map<string, string>;
  releases: Map<string, string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const releaseSuffix = ".release.json";
const specSuffix = ".json";

export const servicesDirectory = (environment: string): string =>
  `infra/environments/${environment}/services`;

async function recordFiles(
  absolute: string,
  relative: string,
  errors: string[],
): Promise<RecordFiles> {
  const files: RecordFiles = { specs: new Map(), releases: new Map() };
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
    const file = `${relative}/${entry}`;
    if (entry.endsWith(releaseSuffix)) {
      files.releases.set(entry.slice(0, -releaseSuffix.length), file);
    } else if (entry.endsWith(specSuffix)) {
      files.specs.set(entry.slice(0, -specSuffix.length), file);
    } else {
      errors.push(
        `${file}: the services directory holds <service>.json (the spec file) and <service>.release.json (the release file) only`,
      );
    }
  }
  return files;
}

async function readRecord(
  root: string,
  file: string,
  errors: string[],
): Promise<ParsedRecord | undefined> {
  const text = await readFile(join(root, file), "utf8");
  try {
    return { file, manifest: JSON.parse(text) as unknown };
  } catch (error) {
    errors.push(
      `${file}: the record must be strict JSON (JSON-compatible YAML): ${String(error)}`,
    );
    return undefined;
  }
}

async function serviceSpecSchema(check: AppRecordCheck): Promise<SchemaNode> {
  const { root, runner, yqVersion } = check;
  let text: string;
  try {
    ({ stdout: text } = await runner.run(
      "yq",
      [
        "--output-format=json",
        '.spec.versions[] | select(.name == "v1alpha1") | .schema.openAPIV3Schema.properties.spec',
        join(root, serviceXrdPath),
      ],
      { capture: true, cwd: root },
    ));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `kore validate reads the Service schema from ${serviceXrdPath} with yq, and yq is not installed: install yq ${yqVersion} with mise (mise install yq@${yqVersion}), then rerun`,
      );
    }
    throw error;
  }
  const spec: unknown = JSON.parse(text);
  if (!isRecord(spec)) {
    throw new Error(
      `${serviceXrdPath} has no v1alpha1 spec schema; the Service XRD must keep its v1alpha1 version`,
    );
  }
  return spec as SchemaNode;
}

async function checkSpecs(
  check: AppRecordCheck,
  specs: Map<string, string>,
  errors: string[],
): Promise<Map<string, ParsedRecord>> {
  const parsed = new Map<string, ParsedRecord>();
  if (specs.size === 0) {
    return parsed;
  }
  const xrdSpec = await serviceSpecSchema(check);
  for (const [stem, file] of specs) {
    const record = await readRecord(check.root, file, errors);
    if (record === undefined) {
      continue;
    }
    parsed.set(stem, record);
    errors.push(
      ...specFileErrors({
        file,
        stem,
        manifest: record.manifest,
        xrdSpec,
        backupTarget: check.backupTarget,
        backupKind: check.backupKind,
      }),
    );
  }
  return parsed;
}

async function checkReleases(
  check: AppRecordCheck,
  files: RecordFiles,
  parsedSpecs: Map<string, ParsedRecord>,
  errors: string[],
): Promise<void> {
  if (files.releases.size === 0) {
    return;
  }
  const releaseSchema = JSON.parse(
    await readFile(join(check.root, serviceReleaseSchemaPath), "utf8"),
  ) as SchemaNode;
  for (const [stem, file] of files.releases) {
    const record = await readRecord(check.root, file, errors);
    if (record === undefined) {
      continue;
    }
    errors.push(
      ...releaseFileErrors({
        file,
        stem,
        manifest: record.manifest,
        releaseSchema,
      }),
    );
    errors.push(
      ...rejectedDigestErrors({
        file,
        components: componentsOf(record.manifest),
      }),
    );
    const spec = parsedSpecs.get(stem);
    if (spec !== undefined) {
      errors.push(
        ...componentCrossErrors({
          releaseFile: file,
          specFile: spec.file,
          release: componentsOf(record.manifest),
          spec: componentsOf(spec.manifest),
        }),
      );
    } else if (!files.specs.has(stem)) {
      errors.push(
        `${file}: a release file needs its spec file ${stem}.json beside it in ${servicesDirectory(check.environment)}`,
      );
    }
  }
}

function componentsOf(manifest: unknown): unknown {
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  return isRecord(spec) ? spec.components : undefined;
}

function organizationOf(manifest: unknown): string | undefined {
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  const organization = isRecord(spec) ? spec.organization : undefined;
  return typeof organization === "string" ? organization : undefined;
}

async function namesEnvironment(
  root: string,
  file: string,
  environment: string,
): Promise<boolean> {
  const manifest: unknown = JSON.parse(
    await readFile(join(root, file), "utf8"),
  );
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  const environments = isRecord(spec) ? spec.environments : undefined;
  return Array.isArray(environments) && environments.includes(environment);
}

async function nameErrors(
  root: string,
  environment: string,
  specs: Map<string, string>,
): Promise<string[]> {
  const entries: NameEntry[] = [...specs].map(([name, file]) => ({
    name,
    file,
  }));
  for (const [name, file] of await registrationPaths(root)) {
    if (await namesEnvironment(root, file, environment)) {
      entries.push({ name, file });
    }
  }
  return duplicateNameErrors(entries);
}

export async function checkAppRecords(
  check: AppRecordCheck,
): Promise<AppRecordReport> {
  const directory = servicesDirectory(check.environment);
  const errors: string[] = [];
  const files = await recordFiles(
    join(check.root, directory),
    directory,
    errors,
  );
  const parsedSpecs = await checkSpecs(check, files.specs, errors);
  await checkReleases(check, files, parsedSpecs, errors);
  errors.push(
    ...(await nameErrors(check.root, check.environment, files.specs)),
  );
  if (check.hostnames !== undefined) {
    errors.push(...(await hostnameFileErrors(check.hostnames, parsedSpecs)));
  }
  const warnings: string[] = [];
  if (check.recordBase !== undefined || files.specs.size > 0) {
    const records: ImmutabilityRecord[] = [];
    for (const [stem, record] of parsedSpecs) {
      const organization = organizationOf(record.manifest);
      if (organization !== undefined) {
        records.push({ stem, file: record.file, organization });
      }
    }
    const report = await immutabilityReport({
      root: check.root,
      runner: check.runner,
      recordBase: check.recordBase,
      records,
    });
    errors.push(...report.errors);
    warnings.push(...report.warnings);
  }
  return {
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
  };
}
