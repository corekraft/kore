export interface JobPolicy {
  Version: "2012-10-17";
  Statement: readonly JobPolicyStatement[];
}

interface JobPolicyStatement {
  Sid: string;
  Effect: "Allow" | "Deny";
  Action: readonly string[];
  Resource: readonly string[];
}

const NO_REMOVAL = [
  "s3:DeleteObject",
  "s3:DeleteObjectVersion",
  "s3:BypassGovernanceRetention",
  "s3:PutObjectRetention",
  "s3:PutObjectLegalHold",
] as const;

const R2_HOST_SUFFIX = ".r2.cloudflarestorage.com";

export interface R2BackupLock {
  bucket: string;
  key: string;
  lock: string;
  expiry: string;
  note: string;
  stack: string;
}

export function isR2Endpoint(endpoint: string): boolean {
  let host: string;
  try {
    host = new URL(endpoint).hostname;
  } catch {
    throw new Error(
      `backup.target.endpoint "${endpoint}" is not a URL; set it to the provider's endpoint origin, for example https://s3.example.com`,
    );
  }
  return host.endsWith(R2_HOST_SUFFIX);
}

export function r2BackupLock(bucket: string, copies: number): R2BackupLock {
  return {
    bucket,
    key: "Object Read & Write, limited to this bucket",
    lock: `every object is locked for ${copies - 1} days from its upload; a delete or an overwrite is refused until then`,
    expiry: `R2 deletes every object ${copies} days after its upload`,
    note: "R2 has no bucket policy, so the bucket lock, not a policy, protects the bucket",
    stack: "infra/tofu/stacks/backup-bucket",
  };
}

export function backupJobPolicy(
  bucket: string,
  environment: string,
): JobPolicy {
  const resource = [`arn:aws:s3:::${bucket}/${environment}/*`];
  return {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "WriteBackupsOnly",
        Effect: "Allow",
        Action: ["s3:PutObject"],
        Resource: resource,
      },
      {
        Sid: "NoDeleteNoRetentionChange",
        Effect: "Deny",
        Action: [...NO_REMOVAL],
        Resource: resource,
      },
    ],
  };
}
