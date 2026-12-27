import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { databaseBackupsFlag } from "./features.js";
import { fakeEnvironment } from "./config-support.js";
import { encryptedSecretFileErrors } from "./secret-files.js";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "secret-files-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function writeRepoFile(path: string, content = "sops: {}\n") {
  const full = join(root, "infra/environments", path);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, content, "utf8");
}

function vpsWithBackups(on = true) {
  return fakeEnvironment({
    name: "vps",
    features: { [databaseBackupsFlag]: on },
  });
}

test("refuses a new encrypted secret file that is not on the exception list, and names the file", async () => {
  await writeRepoFile("vps/secrets/database-password.enc.yaml");
  const errors = await encryptedSecretFileErrors(root, vpsWithBackups());
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("vps/secrets/database-password.enc.yaml");
  expect(errors[0]).toContain("Application secrets never enter git");
});

test("names the decision file that forbids the secret in git, so the refusal can be followed to it", async () => {
  await writeRepoFile("vps/secrets/database-password.enc.yaml");
  const errors = await encryptedSecretFileErrors(root, vpsWithBackups());
  const decisionFile =
    "docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md";
  expect(errors[0]).toContain(decisionFile);
});

test("refuses a new encrypted secret file in controller-secrets that is not on the exception list", async () => {
  await writeRepoFile("vps/controller-secrets/new-token.enc.yaml");
  const errors = await encryptedSecretFileErrors(root, vpsWithBackups());
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("vps/controller-secrets/new-token.enc.yaml");
});

test("adds no error for the encrypted files that the exception list names", async () => {
  await writeRepoFile("vps/secrets/backup-write.enc.yaml");
  await writeRepoFile("vps/secrets/cloudflare-acme-dns01.enc.yaml");
  await writeRepoFile("vps/secrets/cloudflare-external-dns.enc.yaml");
  await writeRepoFile("vps/controller-secrets/backup-write-read.enc.yaml");
  expect(await encryptedSecretFileErrors(root, vpsWithBackups())).toEqual([]);
});

test("refuses an encrypted file in another environment's directory when it is not on the list", async () => {
  await writeRepoFile("nonprod/secrets/new-value.enc.yaml");
  const errors = await encryptedSecretFileErrors(
    root,
    fakeEnvironment({
      name: "nonprod",
      features: { [databaseBackupsFlag]: true },
    }),
  );
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("nonprod/secrets/new-value.enc.yaml");
});

test("adds no error for a plain YAML file in a secrets directory, since it is not encrypted", async () => {
  await writeRepoFile("vps/secrets/README.md", "# notes\n");
  await writeRepoFile("vps/secrets/values.yaml", "name: kore\n");
  expect(await encryptedSecretFileErrors(root, vpsWithBackups())).toEqual([]);
});

test("adds no error when the environment has no secrets directory", async () => {
  expect(await encryptedSecretFileErrors(root, vpsWithBackups())).toEqual([]);
});

test("with database-backups off, adds no error even for a new encrypted secret file", async () => {
  await writeRepoFile("vps/secrets/database-password.enc.yaml");
  expect(await encryptedSecretFileErrors(root, vpsWithBackups(false))).toEqual(
    [],
  );
});
