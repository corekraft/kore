import type { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import {
  encryptDump,
  exportRecipients,
  s3ObjectStore,
  stageLedgerCopy,
} from "../cluster/index.js";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { backupWriteCredentials } from "../security/index.js";

export interface LedgerCopyReport {
  status: "copied";
  environment: string;
  bucket: string;
}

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
): Promise<LedgerCopyReport> {
  const { environment } = repository;
  if (!featureEnabled(environment, "ledger-offsite-copy")) {
    throw new Error(
      `ledger-offsite-copy is off in ${environment.name}; the stage ledger copy runs only where that flag is on, so nothing was read or copied; the flag turns on only through harness flag activate, after its live-run outcome is recorded`,
    );
  }
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}; declare backup.target in the ${environment.name} overlay before copying the stage ledger`,
    );
  }
  const ledger = await readStdin();
  if (ledger.trim() === "") {
    throw new Error(
      `the stage ledger on stdin is empty for ${environment.name}, so nothing was encrypted or stored; pipe the ledger in, as in cat <ledger file> | kore backup ledger-copy --environment ${environment.name}`,
    );
  }
  const port = stageLedgerCopy({
    environment,
    recipients: await exportRecipients(repository),
    kind: declared.target.kind,
    store: s3ObjectStore({
      target: declared.target,
      credentials: await backupWriteCredentials(repository, runner),
    }),
    encrypt: (recipients, plaintext) =>
      encryptDump(runner, recipients, plaintext),
    now: () => new Date(),
  });
  await port.copy(ledger);
  return {
    status: "copied",
    environment: environment.name,
    bucket: declared.target.bucket,
  };
}
