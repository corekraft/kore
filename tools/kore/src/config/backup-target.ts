import {
  credentialNameErrors,
  databaseTargetErrors,
  databaseTargetsSchema,
} from "./backup-database-targets.js";
import { featureEnabled } from "./features.js";
import {
  OWN_TARGET_DOCUMENT,
  OWN_TARGET_TICKET,
} from "./own-target-refusal.js";
import { schemaErrors, type SchemaNode } from "./schema-subset.js";
import { isAgeRecipient, PLACEHOLDER_RECIPIENT } from "./sops-recipients.js";
import type { Environment, Repository } from "./types.js";

export interface BackupTargetDeclaration {
  endpoint: string;
  bucket: string;
  region: string;
  pathStyle: boolean;
  caBundle?: string;
  credentials: { secret: string };
  kind: "interim" | "off-host";
}

export interface BackupFacts {
  targetKind: BackupTargetDeclaration["kind"];
  services: Record<
    string,
    { hasData: boolean; backedUpDatabases?: readonly string[] | undefined }
  >;
}

export interface BackupDatabaseTarget {
  database: string;
  bucket: string;
  credentials: { secret: string };
  servicePath: {
    organization: string;
    suborganization: string;
    service: string;
  };
}

export interface BackupDeclaration {
  target: BackupTargetDeclaration;
  databaseTargets?: BackupDatabaseTarget[];
  retention: { daily: number };
  schedule: string;
}

export const backupFlags = ["database-backups", "openbao-snapshots"];

export const backupSchema: SchemaNode = {
  type: "object",
  required: ["target", "retention", "schedule"],
  properties: {
    target: {
      type: "object",
      required: [
        "endpoint",
        "bucket",
        "region",
        "pathStyle",
        "credentials",
        "kind",
      ],
      properties: {
        endpoint: {
          type: "string",
          pattern: "^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$",
        },
        bucket: {
          type: "string",
          pattern: "^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$",
        },
        region: { type: "string", pattern: "^[a-z0-9-]+$" },
        pathStyle: { type: "boolean" },
        caBundle: { type: "string", minLength: 1 },
        credentials: {
          type: "object",
          required: ["secret"],
          properties: {
            secret: { type: "string" },
          },
        },
        kind: { enum: ["interim", "off-host"] },
      },
    },
    databaseTargets: databaseTargetsSchema,
    retention: {
      type: "object",
      required: ["daily"],
      properties: { daily: { type: "integer" } },
    },
    schedule: { type: "string", pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" },
  },
};

const ipv4 = /^\d{1,3}(\.\d{1,3}){3}$/;

function hostOf(endpoint: string): string | undefined {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return undefined;
  }
}

export function offHostErrors(
  declared: BackupDeclaration,
  platformDomain: string | undefined,
): string[] {
  const { target } = declared;
  if (target?.kind !== "off-host" || typeof target.endpoint !== "string") {
    return [];
  }
  const host = hostOf(target.endpoint);
  if (host === undefined) {
    return [];
  }
  const where =
    "name an endpoint outside the box and its cluster, for example https://s3.example.com, or set backup.target.kind to interim (ADR 0155)";
  if (ipv4.test(host)) {
    return [
      `backup.target.endpoint ${host} is an IP address; an off-host target needs a name outside the box, since the repository holds no address of the box to compare with: use the provider's endpoint name, for example https://s3.example.com, or set backup.target.kind to interim (ADR 0155)`,
    ];
  }
  if (
    platformDomain !== undefined &&
    (host === platformDomain || host.endsWith(`.${platformDomain}`))
  ) {
    return [
      `backup.target.endpoint ${host} is under the platform domain ${platformDomain}, which the box serves, so an off-host target would live on the box; ${where}`,
    ];
  }
  if (!host.includes(".") || /\.(local|svc)$/.test(host)) {
    return [
      `backup.target.endpoint ${host} is a cluster-internal name, so an off-host target would live on the box; ${where}`,
    ];
  }
  return [];
}

function flagWithoutTargetErrors(environment: Environment): string[] {
  if (environment.backup !== undefined) {
    return [];
  }
  return backupFlags
    .filter((name) => environment.features?.[name] === true)
    .map(
      (name) =>
        `flag ${name} is on in the ${environment.name} overlay but backup.target is not declared; declare backup.target, or turn ${name} off (ADR 0155)`,
    );
}

function recipientErrors(
  environment: Environment,
  recipients: string[] | undefined,
): string[] {
  const name = environment.name;
  const entries = (recipients ?? []).filter((entry) => entry !== "");
  if (entries.length === 0) {
    return [
      `.sops.yaml has no age recipient for environments/${name}/ secrets, so backup.target cannot encrypt backups to it; add the public age recipient (age1...) to that creation rule (ADR 0155)`,
    ];
  }
  return entries.flatMap((entry) => {
    if (entry === PLACEHOLDER_RECIPIENT) {
      return [
        `the age recipient in .sops.yaml for ${name} is still the placeholder ${PLACEHOLDER_RECIPIENT}; set it to the public age recipient (age1...) you generated (ADR 0155)`,
      ];
    }
    return isAgeRecipient(entry)
      ? []
      : [
          `"${entry}" in .sops.yaml is not a valid age recipient for ${name} (expected age1 followed by 58 characters); set the public recipient printed by age-keygen`,
        ];
  });
}

const jobImageName = "kore-backup";
const digestPinned = /@sha256:[0-9a-f]{64}$/;

export function jobRecipientErrors(
  flags: Environment["features"],
  environmentName: string,
  sopsRecipients: string[] | undefined,
): string[] {
  if (flags?.["database-backups"] !== true) {
    return [];
  }
  const recipients = (sopsRecipients ?? []).filter((entry) => entry !== "");
  if (recipients.length !== 2) {
    const notSet =
      recipients.length < 2
        ? "the recovery recipient is not set in .sops.yaml. "
        : "";
    return [
      `${notSet}recipients must list two public age recipients for ${environmentName}, the vps recipient and the recovery recipient, and .sops.yaml lists ${recipients.length}: add the owner's recovery public recipient to that creation rule (ADR 0155)`,
    ];
  }
  if (recipients[0] === recipients[1]) {
    return [
      `recipients in .sops.yaml for ${environmentName} list the same recipient twice: replace one with the owner's recovery public recipient, since the recovery recipient must differ from the vps one (ADR 0155)`,
    ];
  }
  return [];
}

function jobInputErrors(repository: Repository): string[] {
  const { environment, sopsRecipients, approved } = repository;
  if (environment.features?.["database-backups"] !== true) {
    return [];
  }
  const errors = jobRecipientErrors(
    environment.features,
    environment.name,
    sopsRecipients,
  );
  const image = approved.images.find(
    (entry) => entry.name === jobImageName,
  )?.image;
  if (image === undefined || !digestPinned.test(image)) {
    errors.push(
      `${jobImageName} must have an approved image in infra/catalog/approved-images.yaml pinned by digest, since the backup job runs by signed digest (ADR 0155)`,
    );
  }
  return errors;
}

function ownTargetErrors(environment: Environment, listed: unknown): string[] {
  if (
    !featureEnabled(environment, "database-backups") ||
    !Array.isArray(listed)
  ) {
    return [];
  }
  return listed.map((entry: unknown, index: number) => {
    const name =
      typeof entry === "object" &&
      entry !== null &&
      "database" in entry &&
      typeof entry.database === "string"
        ? entry.database
        : "a database";
    return `backup.databaseTargets[${index}] names ${name}, which database-backups refuses: no database may have its own backup target, since that path is refused for good; ${OWN_TARGET_TICKET} names the ticket that refuses it; remove the entry; ${OWN_TARGET_DOCUMENT} says why`;
  });
}

const PRODUCTION_DAILY_COPIES = 14;
const NONPROD_DAILY_COPIES = 3;

function retentionErrors(
  declared: BackupDeclaration,
  environmentName: string,
): string[] {
  const daily = declared.retention?.daily;
  if (daily === undefined) {
    return [];
  }
  const allowed =
    daily === PRODUCTION_DAILY_COPIES ||
    (daily === NONPROD_DAILY_COPIES && environmentName === "nonprod");
  if (allowed) {
    return [];
  }
  const fix =
    environmentName === "nonprod"
      ? NONPROD_DAILY_COPIES
      : PRODUCTION_DAILY_COPIES;
  return [
    `backup.retention.daily must be ${PRODUCTION_DAILY_COPIES}, or ${NONPROD_DAILY_COPIES} in the nonprod overlay only; got ${daily} in ${environmentName}; set it to ${fix}`,
  ];
}

export function backupTargetErrors(repository: Repository): string[] {
  const { environment } = repository;
  const declared = environment.backup;
  if (declared === undefined) {
    return flagWithoutTargetErrors(environment);
  }
  return [
    ...schemaErrors(backupSchema, declared, "backup"),
    ...retentionErrors(declared, environment.name),
    ...credentialNameErrors(
      declared.target?.credentials?.secret,
      "backup.target.credentials.secret",
    ),
    ...databaseTargetErrors(declared),
    ...ownTargetErrors(environment, declared.databaseTargets),
    ...offHostErrors(declared, environment.platform?.domain),
    ...recipientErrors(environment, repository.sopsRecipients),
    ...jobInputErrors(repository),
  ];
}
