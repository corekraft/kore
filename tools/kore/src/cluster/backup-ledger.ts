import { featureEnabled, type Environment } from "../config/index.js";
import type { BackupTargetKind } from "./backup-manifest.js";
import { buildLedgerManifest } from "./backup-ledger-manifest.js";
import { backupStamp, ledgerObject } from "./backup-layout.js";
import { backupRecipients } from "./backup-recipients.js";
import type { ObjectStore } from "./backup-s3.js";

export interface StageLedgerCopyOptions {
  environment: Pick<Environment, "name" | "features">;
  recipients: readonly string[];
  kind: BackupTargetKind;
  store: ObjectStore;
  encrypt: (
    recipients: readonly string[],
    plaintext: string,
  ) => Promise<string>;
  now: () => Date;
}

export interface StageLedgerCopyPort {
  copy: (ledger: string) => Promise<void>;
}

export function stageLedgerCopy(
  options: StageLedgerCopyOptions,
): StageLedgerCopyPort {
  const { environment, recipients, kind, store, encrypt, now } = options;
  return {
    async copy(ledger) {
      if (!featureEnabled(environment, "ledger-offsite-copy")) {
        throw new Error(
          `ledger-offsite-copy is off in ${environment.name}; the stage ledger copy runs only where that flag is on, so nothing was encrypted or written; the flag turns on only through harness flag activate, after its live-run outcome is recorded (ADR 0155)`,
        );
      }
      const instant = now();
      const names = ledgerObject(environment.name, backupStamp(instant));
      const checked = backupRecipients({ canary: false, recipients });
      const ciphertext = await encrypt(checked, ledger);
      const manifest = buildLedgerManifest({
        environment: environment.name,
        createdAt: instant.toISOString(),
        file: names.file,
        ciphertext,
        kind,
        recipients: checked,
      });
      await store.put(
        names.object,
        Buffer.from(ciphertext),
        "application/octet-stream",
      );
      await store.put(
        names.manifest,
        Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`),
        "application/json",
      );
    },
  };
}
