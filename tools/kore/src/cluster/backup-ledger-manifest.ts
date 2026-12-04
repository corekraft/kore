import type { BackupTargetKind } from "./backup-manifest.js";
import { sha256 } from "./export-manifest.js";

export interface LedgerManifest {
  version: 1;
  environment: string;
  createdAt: string;
  contents: { kind: "stage-ledger"; format: "jsonl" };
  artifact: { file: string; sha256: string; bytes: number };
  target: { kind: BackupTargetKind };
  recipients: string[];
}

export interface LedgerManifestInput {
  environment: string;
  createdAt: string;
  file: string;
  ciphertext: string;
  kind: BackupTargetKind;
  recipients: readonly string[];
}

export function buildLedgerManifest(
  input: LedgerManifestInput,
): LedgerManifest {
  return {
    version: 1,
    environment: input.environment,
    createdAt: input.createdAt,
    contents: { kind: "stage-ledger", format: "jsonl" },
    artifact: {
      file: input.file,
      sha256: sha256(input.ciphertext),
      bytes: Buffer.byteLength(input.ciphertext),
    },
    target: { kind: input.kind },
    recipients: [...input.recipients],
  };
}
