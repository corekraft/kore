import type { BackupException } from "./backup-exceptions.js";
import { databaseBackupErrors } from "./database-backup.js";
import {
  externalDataErrors,
  type BackupKind,
} from "./external-gateway-data.js";
import { serviceNameErrors } from "./platform-claims.js";
import {
  serviceEnvSecretErrors,
  serviceSecretsFieldOn,
} from "./service-env-secrets.js";
import { serviceSloErrors } from "./service-slo.js";
import { schemaErrors, type SchemaNode } from "./schema-subset.js";

export const serviceApiVersion = "platform.kore.dev/v1alpha1";

const releaseOnlyFields = new Set(["commit", "digest", "attestation", "flags"]);

const specOnlyFields = new Set([
  "organization",
  "repository",
  "path",
  "environments",
  "gateway",
  "hostnames",
  "backup",
  "allowFrom",
  "secrets",
  "resources",
]);

type Manifest = Record<string, unknown>;

const isRecord = (value: unknown): value is Manifest =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function specEnvelope(spec: SchemaNode): SchemaNode {
  return {
    type: "object",
    required: ["apiVersion", "kind", "metadata", "spec"],
    ...(spec.$defs === undefined ? {} : { $defs: spec.$defs }),
    properties: {
      apiVersion: { const: serviceApiVersion },
      kind: { const: "Service" },
      metadata: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string" },
          annotations: {
            type: "object",
            properties: {
              "argocd.argoproj.io/compare-options": {
                const: "IgnoreExtraneous",
              },
            },
          },
        },
      },
      spec,
    },
  };
}

function specUnknownField(stem: string) {
  return (path: string, key: string): string | undefined =>
    releaseOnlyFields.has(key)
      ? `${path} belongs to the release file, not the spec file: only ${stem}.release.json carries image digests, the source commit, attestations and flag state (ADR 0166, ADR 0169)`
      : undefined;
}

function releaseUnknownField(stem: string) {
  return (path: string, key: string): string | undefined => {
    if (key === "flags") {
      return `${path}: flag state is not in the release file; the platform holds it in the separate per-app state file (ADR 0169, #1571)`;
    }
    if (specOnlyFields.has(key)) {
      return `${path} belongs to the spec file, not the release file: only ${stem}.json carries the service's fields (ADR 0166)`;
    }
    return undefined;
  };
}

function recordName(manifest: unknown): string | undefined {
  const name =
    isRecord(manifest) && isRecord(manifest.metadata)
      ? manifest.metadata.name
      : undefined;
  return typeof name === "string" ? name : undefined;
}

function nameErrors(file: string, stem: string, manifest: unknown): string[] {
  const name = recordName(manifest);
  if (name === undefined) {
    return [];
  }
  const errors: string[] = [];
  if (name !== stem) {
    errors.push(
      `${file}: metadata.name ${name} must equal the file name ${stem}, so the record is named after its file`,
    );
  }
  return [...errors, ...serviceNameErrors(name, file)];
}

export interface SpecFileInput {
  file: string;
  stem: string;
  manifest: unknown;
  xrdSpec: SchemaNode;
  backupTarget?: boolean | undefined;
  backupKind?: BackupKind | undefined;
  backupExceptions?: readonly BackupException[] | undefined;
  sloFieldOn?: boolean | undefined;
  features?: Record<string, boolean> | undefined;
}

export function specFileErrors(input: SpecFileInput): string[] {
  const { file, stem, manifest, xrdSpec } = input;
  const backupExceptions = input.backupExceptions ?? [];
  const errors = schemaErrors(specEnvelope(xrdSpec), manifest, "", {
    unknownField: specUnknownField(stem),
  }).map((message) => `${file}: ${message}`);
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  if (isRecord(spec) && spec.components === undefined) {
    errors.push(
      `${file}: spec.components is required: declare frontend, bff or both (a service with neither is refused)`,
    );
  }
  return [
    ...errors,
    ...nameErrors(file, stem, manifest),
    ...serviceSloErrors({
      file,
      manifest,
      sloFieldOn: input.sloFieldOn === true,
    }),
    ...serviceEnvSecretErrors({
      file,
      manifest,
      secretsFieldOn: serviceSecretsFieldOn(input.features),
    }),
    ...databaseBackupErrors({
      file,
      manifest,
      backupTargetDeclared: input.backupTarget === true,
      ...(backupExceptions.length === 0 ? {} : { backupExceptions }),
    }),
    ...externalDataErrors({
      file,
      stem,
      manifest,
      backupKind: input.backupKind,
    }),
  ];
}

export interface ReleaseFileInput {
  file: string;
  stem: string;
  manifest: unknown;
  releaseSchema: SchemaNode;
}

export function releaseFileErrors(input: ReleaseFileInput): string[] {
  const { file, stem, manifest, releaseSchema } = input;
  const errors = schemaErrors(releaseSchema, manifest, "", {
    unknownField: releaseUnknownField(stem),
  }).map((message) => `${file}: ${message}`);
  return [...errors, ...nameErrors(file, stem, manifest)];
}

export interface ComponentCrossInput {
  releaseFile: string;
  specFile: string;
  release: unknown;
  spec: unknown;
}

export function componentCrossErrors(input: ComponentCrossInput): string[] {
  const { releaseFile, specFile, release, spec } = input;
  const declared = isRecord(spec) ? spec : {};
  const released = isRecord(release) ? release : {};
  return Object.keys(released)
    .filter((key) => !(key in declared))
    .map(
      (key) =>
        `${releaseFile}: spec.components.${key} is not declared in ${specFile}; declare the component in the spec file before a release carries its digest`,
    );
}

export interface RejectedDigestInput {
  file: string;
  components: unknown;
}

export function rejectedDigestErrors(input: RejectedDigestInput): string[] {
  const { file, components } = input;
  if (!isRecord(components)) {
    return [];
  }
  return Object.entries(components).flatMap(([name, component]) => {
    if (!isRecord(component) || !Array.isArray(component.rejected)) {
      return [];
    }
    if (!component.rejected.includes(component.digest)) {
      return [];
    }
    return [
      `${file}: spec.components.${name}.rejected lists the current digest ${String(component.digest)}; a rejected digest must differ from the one the release deploys (ADR 0172)`,
    ];
  });
}

export interface NameEntry {
  name: string;
  file: string;
}

export function duplicateNameErrors(entries: readonly NameEntry[]): string[] {
  const owners = new Map<string, string>();
  const errors: string[] = [];
  for (const { name, file } of entries) {
    const owner = owners.get(name);
    if (owner === undefined) {
      owners.set(name, file);
    } else {
      errors.push(
        `${owner} and ${file} both declare the service ${name}: a service name is unique across the cluster (ADR 0166); rename one of them`,
      );
    }
  }
  return errors;
}

export interface OrganizationInput {
  file: string;
  name: string;
  base: string | undefined;
  current: string;
  ref: string;
}

export function organizationChangeErrors(input: OrganizationInput): string[] {
  const { file, name, base, current, ref } = input;
  if (base === undefined || base === current) {
    return [];
  }
  return [
    `${file}: organization is immutable: ${name} declares organization ${base} at ${ref} but sets ${current}; a new suborg means a new service name (ADR 0166)`,
  ];
}
