import { schemaErrors, type SchemaNode } from "./schema-subset.js";

export const backupExceptionApiVersion = "platform.kore.dev/v1alpha1";
export const backupExceptionKind = "BackupException";
export const backupExceptionKinds = ["database", "volume", "bucket"] as const;

export type BackupExceptionKind = (typeof backupExceptionKinds)[number];

export interface BackupExceptionClaim {
  kind: BackupExceptionKind;
  namespace: string;
  name: string;
}

export interface BackupException {
  file: string;
  environment: string;
  name: string;
  claim: BackupExceptionClaim;
  reason: string;
  owner: string;
  reviewDate: string;
  acceptedDataLoss: string;
}

export interface BackupExceptionPath {
  environment: string;
  kind: string;
  namespace: string;
  name: string;
}

export interface BackupExceptionInput {
  file: string;
  environment: string;
  path: BackupExceptionPath;
  manifest: unknown;
  deliveredClaims?: readonly BackupExceptionClaim[] | undefined;
}

const dnsLabelPattern = "^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$";
const dnsLabel = new RegExp(dnsLabelPattern);
const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

const claimSchema: SchemaNode = {
  type: "object",
  required: ["kind", "namespace", "name"],
  properties: {
    kind: { enum: ["database", "volume", "bucket"] },
    namespace: { type: "string", pattern: dnsLabelPattern },
    name: { type: "string", pattern: dnsLabelPattern },
  },
};

const recordSchema: SchemaNode = {
  type: "object",
  required: ["apiVersion", "kind", "metadata", "spec"],
  properties: {
    apiVersion: { const: backupExceptionApiVersion },
    kind: { const: backupExceptionKind },
    metadata: {
      type: "object",
      required: ["name"],
      properties: { name: { type: "string", pattern: dnsLabelPattern } },
    },
    spec: {
      type: "object",
      required: ["environment", "claim", "reason", "owner", "reviewDate", "acceptedDataLoss"],
      properties: {
        environment: { type: "string" },
        claim: claimSchema,
        reason: { type: "string" },
        owner: { type: "string" },
        reviewDate: { type: "string" },
        acceptedDataLoss: { type: "string" },
      },
    },
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string => (typeof value === "string" ? value : "");

function isBackupExceptionKind(value: unknown): value is BackupExceptionKind {
  return value === "database" || value === "volume" || value === "bucket";
}

function isCalendarDay(value: unknown): boolean {
  if (typeof value !== "string") {
    return false;
  }
  const match = datePattern.exec(value);
  if (match === null) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function schemaMessage(file: string, message: string): string {
  const fix = message.includes("remove it")
    ? ""
    : "; set the field to a value the BackupException format allows";
  return `${file}: ${message}${fix}`;
}

function textFieldErrors(
  file: string,
  field: string,
  value: unknown,
  singleLine: boolean,
): string[] {
  const text = typeof value === "string" ? value : undefined;
  const present = text !== undefined && text.trim() !== "";
  if (present && (!singleLine || !/[\r\n]/.test(text))) {
    return [];
  }
  const shape = singleLine ? "a non-empty single-line string" : "a non-empty string";
  return [`${file}: ${field} must be ${shape}; write a value for ${field}`];
}

function claimOf(
  claim: Record<string, unknown>,
  path: BackupExceptionPath,
): BackupExceptionClaim {
  return {
    kind: isBackupExceptionKind(claim.kind) ? claim.kind : "database",
    namespace: textOf(claim.namespace) || path.namespace,
    name: textOf(claim.name) || path.name,
  };
}

function deliveredClaimErrors(
  input: BackupExceptionInput,
  claim: BackupExceptionClaim,
): string[] {
  const delivered = input.deliveredClaims;
  if (delivered === undefined) {
    return [];
  }
  const found = delivered.some(
    (entry) =>
      entry.kind === claim.kind &&
      entry.namespace === claim.namespace &&
      entry.name === claim.name,
  );
  return found
    ? []
    : [
        `${input.file}: spec.claim ${claim.kind}/${claim.namespace}/${claim.name} is not a claim of ${input.environment}'s delivered records; write the exception for a delivered claim or remove this record`,
      ];
}

function recordFields(input: BackupExceptionInput): {
  metadata: Record<string, unknown>;
  spec: Record<string, unknown>;
  claim: Record<string, unknown>;
} {
  const manifest = isRecord(input.manifest) ? input.manifest : {};
  const metadata = isRecord(manifest.metadata) ? manifest.metadata : {};
  const spec = isRecord(manifest.spec) ? manifest.spec : {};
  return { metadata, spec, claim: isRecord(spec.claim) ? spec.claim : {} };
}

function semanticErrors(input: BackupExceptionInput): string[] {
  const { file, path, environment } = input;
  const { metadata, spec, claim } = recordFields(input);
  const parsedClaim = claimOf(claim, path);
  const errors: string[] = [];
  if (textOf(metadata.name) !== path.name) {
    errors.push(
      `${file}: metadata.name ${textOf(metadata.name)} must equal the file name ${path.name}; rename the record or the file so they match`,
    );
  }
  if (
    textOf(spec.environment) !== environment ||
    textOf(spec.environment) !== path.environment
  ) {
    errors.push(
      `${file}: spec.environment ${JSON.stringify(spec.environment)} must equal the environment ${environment} of the file path and the loaded environment; set spec.environment to ${environment} or move the record under that environment`,
    );
  }
  if (parsedClaim.kind !== path.kind) {
    errors.push(`${file}: spec.claim.kind ${parsedClaim.kind} must equal the kind in the file path ${path.kind}; move the file under ${parsedClaim.kind}/ or set spec.claim.kind to ${path.kind}`);
  }
  if (parsedClaim.namespace !== path.namespace) {
    errors.push(`${file}: spec.claim.namespace ${parsedClaim.namespace} must equal the path segment ${path.namespace}; rename it or move the file so they match`);
  }
  if (parsedClaim.name !== path.name) {
    errors.push(`${file}: spec.claim.name ${parsedClaim.name} must equal the path segment ${path.name}; rename it or move the file so they match`);
  }
  errors.push(...textFieldErrors(file, "spec.reason", spec.reason, false));
  errors.push(...textFieldErrors(file, "spec.owner", spec.owner, true));
  if (!isCalendarDay(spec.reviewDate)) {
    errors.push(
      `${file}: spec.reviewDate must be a real calendar day in YYYY-MM-DD form; set spec.reviewDate to the day the exception must be reviewed, for example 2027-01-31`,
    );
  }
  errors.push(
    ...textFieldErrors(file, "spec.acceptedDataLoss", spec.acceptedDataLoss, false),
  );
  errors.push(...deliveredClaimErrors(input, parsedClaim));
  return errors;
}

export function backupExceptionErrors(
  input: BackupExceptionInput,
): string[] {
  if (!isRecord(input.manifest)) {
    return [
      `${input.file}: a BackupException record must be a mapping with apiVersion, kind, metadata and spec; write it as a YAML mapping`,
    ];
  }
  const schema = schemaErrors(recordSchema, input.manifest, "", {
    unknownField: (fieldPath) =>
      `${fieldPath} is not a field of a BackupException; remove it; allowed fields are apiVersion, kind, metadata.name, spec.environment, spec.claim, spec.reason, spec.owner, spec.reviewDate and spec.acceptedDataLoss`,
  }).map((message) => schemaMessage(input.file, message));
  if (schema.length > 0) {
    return schema;
  }
  return semanticErrors(input);
}

export function backupExceptionRecord(
  input: BackupExceptionInput,
): BackupException {
  const errors = backupExceptionErrors(input);
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  const { metadata, spec, claim } = recordFields(input);
  return {
    file: input.file,
    environment: textOf(spec.environment),
    name: textOf(metadata.name),
    claim: claimOf(claim, input.path),
    reason: textOf(spec.reason),
    owner: textOf(spec.owner),
    reviewDate: textOf(spec.reviewDate),
    acceptedDataLoss: textOf(spec.acceptedDataLoss),
  };
}

function claimKey(claim: BackupExceptionClaim): string {
  return `${claim.kind}/${claim.namespace}/${claim.name}`;
}

export function duplicateBackupExceptionErrors(
  records: readonly BackupException[],
): string[] {
  const owners = new Map<string, BackupException>();
  const errors: string[] = [];
  for (const record of records) {
    const key = claimKey(record.claim);
    const owner = owners.get(key);
    if (owner === undefined) {
      owners.set(key, record);
    } else {
      errors.push(
        `${owner.file} and ${record.file} both declare a BackupException for ${key}; one exception covers one claim only: keep one record and delete the other`,
      );
    }
  }
  return errors;
}

export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function isBackupExceptionActive(
  record: Pick<BackupException, "reviewDate">,
  now: Date = new Date(),
): boolean {
  return utcDay(now) <= record.reviewDate;
}

export function activeBackupExceptions(
  records: readonly BackupException[],
  now: Date = new Date(),
): BackupException[] {
  return records.filter((record) => isBackupExceptionActive(record, now));
}
