import type { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import {
  encryptDump,
  exportRecipients,
  s3ObjectAdmin,
  s3ObjectStore,
  stageLedgerCopy,
} from "../cluster/index.js";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  absentLedgerCopyCredential,
  ledgerCopyCredentials,
} from "../security/index.js";

export interface LedgerCopyReport {
  status: "copied";
  environment: string;
  bucket: string;
  warning?: string;
}

export interface LedgerCopySkip {
  status: "skipped";
  environment: string;
  message: string;
}

export type LedgerCopyOutcome = LedgerCopyReport | LedgerCopySkip;

export async function readStageLedger(
  stream: Readable & { isTTY?: boolean } = process.stdin,
): Promise<string> {
  if (stream.isTTY) {
    throw new Error(
      "kore backup ledger-copy reads the stage ledger from stdin, and stdin is a terminal, so nothing was read or copied; pipe the ledger in, as in cat <ledger file> | kore backup ledger-copy --environment <name>",
    );
  }
  return await text(stream);
}

export async function ledgerCopy(
  repository: Repository,
  runner: Runner,
  readStdin: () => Promise<string> = () => readStageLedger(),
): Promise<LedgerCopyOutcome> {
  const { environment } = repository;
  const offsiteCopyOn = featureEnabled(environment, "ledger-offsite-copy");
  if (!offsiteCopyOn) {
    return {
      status: "skipped",
      environment: environment.name,
      message: `ledger-offsite-copy is off in ${environment.name}; the stage ledger copy runs only where that flag is on, so nothing was read or copied; the flag turns on only through harness flag activate, after its live-run outcome is recorded`,
    };
  }
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}; declare backup.target in the ${environment.name} overlay before copying the stage ledger`,
    );
  }
  const absent = await absentLedgerCopyCredential();
  if (absent !== undefined) {
    return {
      status: "skipped",
      environment: environment.name,
      message: `${absent}; the stage ledger copy of ${environment.name} was skipped, so nothing was read or copied; follow the section "Owner steps" in the record about the ledger copy write credential, 0314-the-ledger-copy-write-credential-is-a-recorded-exception-to-secrets-living-only-in-the-store.md, to create the credential on kore-agents, then rerun cat <ledger file> | kore backup ledger-copy --environment ${environment.name}`,
    };
  }
  const ledger = await readStdin();
  if (ledger.trim() === "") {
    throw new Error(
      `the stage ledger on stdin is empty for ${environment.name}, so nothing was encrypted or stored; pipe the ledger in, as in cat <ledger file> | kore backup ledger-copy --environment ${environment.name}`,
    );
  }
  const credentials = await ledgerCopyCredentials(environment);
  const admin = s3ObjectAdmin({
    target: declared.target,
    credentials,
    listCredential: "write credential",
  });
  const port = stageLedgerCopy({
    environment,
    recipients: await exportRecipients(repository),
    kind: declared.target.kind,
    bucket: declared.target.bucket,
    store: s3ObjectStore({ target: declared.target, credentials }),
    list: admin.list,
    encrypt: (recipients, plaintext) =>
      encryptDump(runner, recipients, plaintext),
    now: () => new Date(),
  });
  const { warning } = await port.copy(ledger);
  return {
    status: "copied",
    environment: environment.name,
    bucket: declared.target.bucket,
    ...(warning === undefined ? {} : { warning }),
  };
}
