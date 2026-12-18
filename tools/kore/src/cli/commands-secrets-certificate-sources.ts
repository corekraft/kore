import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  encryptDump,
  exportRecipients,
  s3ObjectStore,
} from "../cluster/index.js";
import { environmentRecipients, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { backupWriteCredentials } from "../security/index.js";

export const REAL_DATA_ENVIRONMENTS: readonly string[] = [
  "nonprod",
  "prod",
  "vps",
];

export interface CaptureSources {
  recipients: readonly string[];
  otherRealDataRules: readonly (readonly string[])[];
  store: ReturnType<typeof s3ObjectStore>;
  encrypt: (
    recipients: readonly string[],
    plaintext: string,
  ) => Promise<string>;
}

export type CaptureSourcesReader = (
  repository: Repository,
  runner: Runner,
) => Promise<CaptureSources>;

export function otherRealDataRulesOf(
  sopsText: string,
  environment: string,
): string[][] {
  return REAL_DATA_ENVIRONMENTS.filter((name) => name !== environment)
    .map((name) => environmentRecipients(sopsText, name))
    .filter((rule): rule is string[] => rule !== undefined);
}

export async function productionSources(
  repository: Repository,
  runner: Runner,
): Promise<CaptureSources> {
  const { environment, root } = repository;
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}; declare backup.target in the ${environment.name} overlay before capturing a certificate Secret`,
    );
  }
  const sopsText = await readFile(join(root, ".sops.yaml"), "utf8");
  return {
    recipients: await exportRecipients(repository),
    otherRealDataRules: otherRealDataRulesOf(sopsText, environment.name),
    store: s3ObjectStore({
      target: declared.target,
      credentials: await backupWriteCredentials(repository, runner),
    }),
    encrypt: (recipients, plaintext) =>
      encryptDump(runner, recipients, plaintext),
  };
}
