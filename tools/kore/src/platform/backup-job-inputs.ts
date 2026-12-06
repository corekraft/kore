import {
  type ApprovedImageManifest,
  type Environment,
  isAgeRecipient,
  PLACEHOLDER_RECIPIENT,
  type Repository,
} from "../config/index.js";

export interface BackupJobResources {
  cpu: string;
  memory: string;
}

export interface BackupJobInputs {
  schedule: string;
  credentialSecret: string;
  recipients: string[];
  image: string;
  resources: BackupJobResources;
}

export type BackupJobSources = Pick<
  Repository,
  "environment" | "sopsRecipients" | "approved"
>;

const jobImageName = "kore-backup";
const scheduleShape = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const digestPinned = /@sha256:[0-9a-f]{64}$/;

export function backupJobInputs(sources: BackupJobSources): BackupJobInputs {
  const { environment, sopsRecipients, approved } = sources;
  const schedule = environment.backup?.schedule;
  const credentialSecret = environment.backup?.target?.credentials?.secret;
  const recipients = (sopsRecipients ?? []).filter((entry) => entry !== "");
  const image = approvedImage(approved);
  const refusals = [
    ...scheduleRefusals(environment, schedule),
    ...credentialRefusals(environment, credentialSecret),
    ...recipientRefusals(environment, recipients),
    ...imageRefusals(image),
  ];
  if (
    refusals.length > 0 ||
    schedule === undefined ||
    credentialSecret === undefined ||
    image === undefined
  ) {
    throw new Error(
      `the database backup job cannot be handed its inputs: ${refusals.join("; ")} (ADR 0155)`,
    );
  }
  return {
    schedule,
    credentialSecret,
    recipients,
    image,
    resources: { cpu: "250m", memory: "384Mi" },
  };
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
