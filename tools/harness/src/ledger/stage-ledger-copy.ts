import { CommandError, type FileSystem } from "../runtime/index.js";
import { DEFAULT_LEDGER } from "./ledger.js";

export const BACKUP_FLAG = "database-backups";

export interface LedgerCopy {
  copy(ledger: string): Promise<void>;
}

export type StageLedgerCopy =
  { status: "copied" } | { status: "skipped"; message: string };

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

async function readLedger(fs: FileSystem, root: string): Promise<string> {
  const path = `${root}/${DEFAULT_LEDGER}`;
  try {
    return await fs.readFile(path);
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
): Promise<StageLedgerCopy> {
  const { environment } = overlay;
  if (overlay.features[BACKUP_FLAG] !== true) {
    return {
      status: "skipped",
      message: `${BACKUP_FLAG} is off in ${environment}; the stage ledger copy runs only where that flag is on, so nothing was read or copied`,
    };
  }
  if (!declaresTarget(overlay.text)) {
    return {
      status: "skipped",
      message: `backup.target is not declared in ${environment}; declare it in the overlay, or turn ${BACKUP_FLAG} off, so the stage ledger copy has nowhere to write and nothing was read or copied`,
    };
  }
  await copy.copy(await readLedger(fs, root));
  return { status: "copied" };
}
