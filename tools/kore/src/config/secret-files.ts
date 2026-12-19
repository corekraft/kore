import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { acmeDns01TokenDocument } from "./acme-dns01-token-document.js";
import { databaseBackupsFlag, featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

const secretDirectories = ["secrets", "controller-secrets"];

const encryptedSuffix = ".enc.yaml";

const applicationSecretsDecisionFile =
  "docs/domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md";

export const secretExceptionDocuments: readonly string[] = [
  `nonprod/secrets/${acmeDns01TokenDocument}`,
  `prod/secrets/${acmeDns01TokenDocument}`,
  "vps/secrets/backup-write.enc.yaml",
  `vps/secrets/${acmeDns01TokenDocument}`,
  "vps/secrets/cloudflare-external-dns.enc.yaml",
  "vps/controller-secrets/backup-write-read.enc.yaml",
  "local/secrets/sops-canary.enc.yaml",
];

async function filesIn(directory: string): Promise<string[]> {
  try {
    return await readdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

function notOnListError(path: string): string {
  return `infra/environments/${path} is an encrypted secret file that is not on the exception list. Application secrets never enter git, not even encrypted; the decision is ${applicationSecretsDecisionFile}. Move the value into the secrets API of the Secrets product, then remove the file from git.`;
}

export async function encryptedSecretFileErrors(
  root: string,
  environment: Environment,
): Promise<string[]> {
  if (!featureEnabled(environment, databaseBackupsFlag)) {
    return [];
  }
  const errors: string[] = [];
  for (const directory of secretDirectories) {
    const files = await filesIn(
      join(root, "infra/environments", environment.name, directory),
    );
    for (const file of files.sort()) {
      if (!file.endsWith(encryptedSuffix)) {
        continue;
      }
      const path = `${environment.name}/${directory}/${file}`;
      if (!secretExceptionDocuments.includes(path)) {
        errors.push(notOnListError(path));
      }
    }
  }
  return errors;
}
