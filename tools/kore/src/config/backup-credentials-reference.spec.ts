import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { backupTargetErrors } from "./backup-target.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import type { BackupDeclaration } from "./types.js";

const RECIPIENT = `age1${"q".repeat(58)}`;

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "backup-credentials-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function declarationFromFile(secret: string): Promise<BackupDeclaration> {
  const file = join(root, "backup-declaration.json");
  await writeFile(
    file,
    JSON.stringify({
      target: {
        endpoint: "https://s3.example.com",
        bucket: "kore-backups",
        region: "us-east-1",
        pathStyle: true,
        credentials: { secret },
        kind: "interim",
      },
      retention: { daily: 14 },
      schedule: "03:30",
    }),
    "utf8",
  );
  return JSON.parse(await readFile(file, "utf8")) as BackupDeclaration;
}

function repositoryFor(backup: BackupDeclaration) {
  return fakeRepository({
    environment: fakeEnvironment({
      name: "vps",
      provider: "managed",
      platform: { domain: "kore.internal", organizationId: "platform" },
      backup,
    }),
    sopsRecipients: [RECIPIENT],
  });
}

test("accepts a credentials reference that is a name", async () => {
  const backup = await declarationFromFile("kore-backup-target");
  expect(backupTargetErrors(repositoryFor(backup))).toEqual([]);
});

test("refuses a credentials reference that holds a value, not a name, and names the field and the fix without echoing the value", async () => {
  const backup = await declarationFromFile("AKIAEXAMPLEKEY/secret value");
  const errors = backupTargetErrors(repositoryFor(backup));
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("backup.target.credentials.secret");
  expect(errors[0]).toContain("is not a name");
  expect(errors[0]).toContain("lowercase letters, digits and hyphens");
  expect(errors[0]).not.toContain("AKIAEXAMPLEKEY");
});

test("refuses a credentials reference with a slash, since a path is not a name", async () => {
  const backup = await declarationFromFile("kore-backup/target");
  expect(backupTargetErrors(repositoryFor(backup))).toHaveLength(1);
});
