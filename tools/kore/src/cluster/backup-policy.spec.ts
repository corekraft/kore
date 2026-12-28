import { expect, test } from "vitest";
import {
  backupJobPolicy,
  isR2Endpoint,
  r2BackupLock,
} from "./backup-policy.js";

test("an endpoint on the Cloudflare R2 domain is an R2 target", () => {
  expect(isR2Endpoint("https://0123abcd.r2.cloudflarestorage.com")).toBe(true);
});

test("an S3-compatible endpoint is not an R2 target", () => {
  expect(isR2Endpoint("https://s3.example.com")).toBe(false);
});

test("an endpoint that names the R2 domain only in its path is not an R2 target", () => {
  expect(isR2Endpoint("https://s3.example.com/.r2.cloudflarestorage.com")).toBe(
    false,
  );
});

test("an endpoint that is not a URL is refused, naming the overlay field and the form it needs", () => {
  expect(() => isR2Endpoint("s3 box")).toThrow(
    new Error(
      'backup.target.endpoint "s3 box" is not a URL; set it to the provider\'s endpoint origin, for example https://s3.example.com',
    ),
  );
});

test("the R2 lock names the bucket, its one writer key, the lock of one day less than its copies and the expiry of its copies, and points to the stack that makes them", () => {
  expect(r2BackupLock("kore-backups", 14)).toEqual({
    bucket: "kore-backups",
    key: "Object Read & Write, limited to this bucket",
    lock: "every object is locked for 13 days from its upload; a delete or an overwrite is refused until then",
    expiry: "R2 deletes every object 14 days after its upload",
    note: "R2 has no bucket policy, so the bucket lock, not a policy, protects the bucket",
    stack: "infra/tofu/stacks/backup-bucket",
  });
});

test("the nonprod R2 lock names its 2-day lock and its 3-day expiry, the copies its overlay keeps", () => {
  expect(r2BackupLock("kore-backups-nonprod", 3)).toEqual({
    bucket: "kore-backups-nonprod",
    key: "Object Read & Write, limited to this bucket",
    lock: "every object is locked for 2 days from its upload; a delete or an overwrite is refused until then",
    expiry: "R2 deletes every object 3 days after its upload",
    note: "R2 has no bucket policy, so the bucket lock, not a policy, protects the bucket",
    stack: "infra/tofu/stacks/backup-bucket",
  });
});

test("the job's policy allows one action, creating objects under its environment's prefix", () => {
  expect(backupJobPolicy("backups", "vps").Statement[0]).toEqual({
    Sid: "WriteBackupsOnly",
    Effect: "Allow",
    Action: ["s3:PutObject"],
    Resource: ["arn:aws:s3:::backups/vps/*"],
  });
});

test("the job's policy explicitly denies every delete, retention and legal-hold right on its objects", () => {
  expect(backupJobPolicy("backups", "vps").Statement[1]).toEqual({
    Sid: "NoDeleteNoRetentionChange",
    Effect: "Deny",
    Action: [
      "s3:DeleteObject",
      "s3:DeleteObjectVersion",
      "s3:BypassGovernanceRetention",
      "s3:PutObjectRetention",
      "s3:PutObjectLegalHold",
    ],
    Resource: ["arn:aws:s3:::backups/vps/*"],
  });
});

test("no statement grants a wildcard, a list, or a read, so the job cannot see or remove what it wrote", () => {
  const granted = backupJobPolicy("backups", "vps")
    .Statement.filter((statement) => statement.Effect === "Allow")
    .flatMap((statement) => statement.Action);
  expect(granted).toEqual(["s3:PutObject"]);
  expect(granted.join(" ")).not.toMatch(/\*|Delete|Get|List|Bypass/);
});
