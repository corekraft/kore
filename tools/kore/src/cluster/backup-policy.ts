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
