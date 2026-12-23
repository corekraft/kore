import {
  type ApprovedImageManifest,
  type BackupDatabaseTarget,
  type BackupFacts,
  canaryClaim,
  canaryDrillRecipient,
  databaseBackupsFlag,
  databaseTargetErrors,
  type Environment,
  isAgeRecipient,
  PLACEHOLDER_RECIPIENT,
  platformOwnedClaims,
  type Repository,
  serviceNamespace,
} from "../config/index.js";

export interface BackupJobTarget {
  endpoint: string;
  bucket: string;
  region: string;
  pathStyle: boolean;
  kind: "interim" | "off-host";
}

export interface BackedUpDatabase {
  service: string;
  database: string;
  namespace: string;
  cluster: string;
  postgresDatabase: string;
  host: string;
  user: string;
  passwordSecret: string;
  bucket?: string;
  credentialSecret?: string;
  servicePath?: BackupDatabaseTarget["servicePath"];
  drillRecipient?: string | undefined;
}

export interface BackupJobInputs {
  schedule: string;
  credentialSecret: string;
  recipients: string[];
  image: string;
  target: BackupJobTarget;
  databases: BackedUpDatabase[];
}

export type BackupJobSources = Pick<
  Repository,
  "catalog" | "environment" | "sopsRecipients" | "approved" | "backupFacts"
>;

const jobImageName = "kore-backup";
const scheduleShape = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const digestPinned = /@sha256:[0-9a-f]{64}$/;
const dumpPostgresDatabase = "app";
const dumpUser = "app_backup";

export function backupJobInputs(sources: BackupJobSources): BackupJobInputs {
  const { environment, sopsRecipients, approved, backupFacts } = sources;
  const schedule = environment.backup?.schedule;
  const target = environment.backup?.target;
  const credentialSecret = target?.credentials?.secret;
  const recipients = (sopsRecipients ?? []).filter((entry) => entry !== "");
  const image = approvedImage(approved);
  const refusals = [
    ...scheduleRefusals(environment, schedule),
    ...targetRefusals(environment),
    ...credentialRefusals(environment, credentialSecret),
    ...recipientRefusals(environment, recipients),
    ...imageRefusals(image),
    ...databaseRefusals(environment, backupFacts),
    ...databaseTargetErrors(environment.backup),
  ];
  if (
    refusals.length > 0 ||
    schedule === undefined ||
    target === undefined ||
    credentialSecret === undefined ||
    image === undefined
  ) {
    throw new Error(
      `the database backup job cannot be handed its inputs: ${refusals.join("; ")} (ADR 0155)`,
    );
  }
  const databases = backedUpDatabases(sources, backupFacts);
  refuseUnmatchedTargets(environment, databases);
  return {
    schedule,
    credentialSecret,
    recipients,
    image,
    target: {
      endpoint: target.endpoint,
      bucket: target.bucket,
      region: target.region,
      pathStyle: target.pathStyle,
      kind: target.kind,
    },
    databases,
  };
}

function backedUpDatabases(
  sources: Pick<Repository, "catalog" | "environment">,
  backupFacts: BackupFacts | undefined,
): BackedUpDatabase[] {
  const drillOn = sources.environment.features?.[databaseBackupsFlag] === true;
  const serviceClaims = Object.entries(backupFacts?.services ?? {}).flatMap(
    ([service, record]) =>
      (record.backedUpDatabases ?? []).map((cluster) => ({
        service,
        cluster,
        namespace: serviceNamespace(service, sources.environment.name),
      })),
  );
  return [
    ...serviceClaims,
    ...platformOwnedClaims(
      sources,
      serviceClaims.map((claim) => claim.cluster),
    ),
  ].map(({ service, cluster, namespace }) => ({
    service,
    database: cluster,
    namespace,
    cluster,
    postgresDatabase: dumpPostgresDatabase,
    host: `${cluster}-dump.${namespace}.svc`,
    user: dumpUser,
    passwordSecret: `${cluster}-backup`,
    drillRecipient:
      drillOn && cluster === canaryClaim.name
        ? canaryDrillRecipient
        : undefined,
    ...ownTarget(sources.environment, cluster),
  }));
}

function ownTarget(
  environment: Environment,
  cluster: string,
): Pick<BackedUpDatabase, "bucket" | "credentialSecret" | "servicePath"> {
  const own = environment.backup?.databaseTargets?.find(
    ({ database }) => database === cluster,
  );
  if (own === undefined) {
    return {};
  }
  return {
    bucket: own.bucket,
    credentialSecret: own.credentials.secret,
    servicePath: own.servicePath,
  };
}

function refuseUnmatchedTargets(
  environment: Environment,
  databases: readonly BackedUpDatabase[],
): void {
  const known = databases.map(({ cluster }) => cluster);
  const unknown = (environment.backup?.databaseTargets ?? [])
    .map(({ database }) => database)
    .filter((database) => !known.includes(database));
  if (unknown.length > 0) {
    throw new Error(
      `backup.databaseTargets names ${unknown.join(", ")}, which the ${environment.name} backup job does not back up: use one of ${known.join(", ")}, set backup: true on the database, or remove the entry`,
    );
  }
  for (const { database, credentials } of environment.backup?.databaseTargets ??
    []) {
    const copied = databases.find(
      ({ passwordSecret }) => passwordSecret === credentials.secret,
    );
    if (copied !== undefined) {
      throw new Error(
        `backup.databaseTargets gives ${database} the Secret ${credentials.secret}, which is the password copy of ${copied.cluster} in the backup namespace: one would overwrite the other, so use another name, for example ${database}-backup-write`,
      );
    }
    const sharing = databases.filter(({ cluster }) => cluster === database);
    if (sharing.length > 1) {
      throw new Error(
        `backup.databaseTargets names ${database}, which ${sharing.length} databases of the ${environment.name} backup job share (${sharing.map(({ namespace }) => namespace).join(", ")}): the path of a backup holds no namespace, so their backups would mix; rename one database, or remove the entry`,
      );
    }
  }
}

function databaseRefusals(
  environment: Environment,
  backupFacts: BackupFacts | undefined,
): string[] {
  if (backupFacts === undefined) {
    return [
      `backupFacts must be handed in for the ${environment.name} overlay: declare backup.target in the overlay, or turn database-backups off`,
    ];
  }
  return Object.entries(backupFacts.services)
    .filter(
      ([, record]) => record.hasData && record.backedUpDatabases === undefined,
    )
    .map(
      ([service]) =>
        `service ${service} has data but no backed-up database list in the backup facts, so the job cannot tell which databases to dump: its service file needs a readable spec, or turn database-backups off`,
    );
}

function scheduleRefusals(
  environment: Environment,
  schedule: string | undefined,
): string[] {
  if (schedule !== undefined && scheduleShape.test(schedule)) {
    return [];
  }
  return [
    `backup.schedule must be an HH:MM time in the ${environment.name} overlay, for example 03:30, or turn database-backups off`,
  ];
}

function targetRefusals(environment: Environment): string[] {
  if (environment.backup?.target !== undefined) {
    return [];
  }
  return [
    `backup.target must be declared in the ${environment.name} overlay, with its endpoint, bucket, region, path style, kind and credentials Secret, or turn database-backups off`,
  ];
}

function credentialRefusals(
  environment: Environment,
  credentialSecret: string | undefined,
): string[] {
  if (credentialSecret !== undefined) {
    return [];
  }
  return [
    `backup.target.credentials.secret must name the write-only Secret in the ${environment.name} overlay, or turn database-backups off`,
  ];
}

function recipientRefusals(
  environment: Environment,
  recipients: readonly string[],
): string[] {
  if (recipients.length !== 2) {
    return [
      `recipients must list two public age recipients for ${environment.name}, the vps recipient and the recovery recipient, and .sops.yaml lists ${recipients.length}: add the owner's recovery public recipient to that creation rule`,
    ];
  }
  const invalid = recipients.filter(
    (entry) => entry === PLACEHOLDER_RECIPIENT || !isAgeRecipient(entry),
  );
  if (invalid.length > 0) {
    return [
      `recipients in .sops.yaml for ${environment.name} must be public age1 recipients, not the placeholder or another value; set the public recipient printed by age-keygen`,
    ];
  }
  if (recipients[0] === recipients[1]) {
    return [
      `recipients in .sops.yaml for ${environment.name} list the same recipient twice: replace one with the owner's recovery public recipient, since the recovery recipient must differ from the vps one`,
    ];
  }
  return [];
}

function approvedImage(approved: ApprovedImageManifest): string | undefined {
  return approved.images.find((entry) => entry.name === jobImageName)?.image;
}

function imageRefusals(image: string | undefined): string[] {
  if (image === undefined) {
    return [
      `${jobImageName} has no approved image in infra/catalog/approved-images.yaml: approve its release digest there`,
    ];
  }
  if (!digestPinned.test(image)) {
    return [
      `${jobImageName} image ${image} is not pinned by digest: the job runs by signed digest, so the approved entry must name @sha256:`,
    ];
  }
  return [];
}
