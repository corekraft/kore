import {
  CommandError,
  nodeArchiveFiles,
  type ArchiveFiles,
  type FileSystem,
} from "../runtime/index.js";
import { historyText } from "./ledger-archive.js";
import { DEFAULT_LEDGER } from "./ledger.js";

export const LEDGER_OFFSITE_FLAG = "ledger-offsite-copy";

export type StageLedgerCopy =
  | { status: "copied"; warning?: string }
  | { status: "skipped"; message: string };

export interface LedgerCopy {
  copy(ledger: string): Promise<StageLedgerCopy>;
}

export interface OverlayView {
  readonly environment: string;
  readonly text: string;
  readonly features: Readonly<Record<string, boolean>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function declaresTarget(text: string): boolean {
  const manifest: unknown = JSON.parse(text);
  const backup = isRecord(manifest) ? manifest["backup"] : undefined;
  return isRecord(backup) && backup["target"] !== undefined;
}

async function readLedger(
  fs: FileSystem,
  files: ArchiveFiles,
  root: string,
): Promise<string> {
  const path = `${root}/${DEFAULT_LEDGER}`;
  try {
    return await historyText(fs, files, path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new CommandError(
        `no stage ledger at ${path}; the delivery loop writes it as it runs, so run the loop once, then rerun the copy`,
      );
    }
    throw error;
  }
}

export async function copyStageLedger(
  overlay: OverlayView,
  fs: FileSystem,
  root: string,
  copy: LedgerCopy,
  files: ArchiveFiles = nodeArchiveFiles,
): Promise<StageLedgerCopy> {
  const { environment } = overlay;
  if (overlay.features[LEDGER_OFFSITE_FLAG] !== true) {
    return {
      status: "skipped",
      message: `${LEDGER_OFFSITE_FLAG} is off in ${environment}; the stage ledger copy runs only where that flag is on, so nothing was read or copied`,
    };
  }
  if (!declaresTarget(overlay.text)) {
    return {
      status: "skipped",
      message: `backup.target is not declared in ${environment}; declare it in the overlay, or turn ${LEDGER_OFFSITE_FLAG} off, so the stage ledger copy has nowhere to write and nothing was read or copied`,
    };
  }
  return await copy.copy(await readLedger(fs, files, root));
}
