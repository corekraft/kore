import { environments, readOverlay } from "../flag/index.js";
import type { CommandContext, FileSystem } from "../runtime/index.js";
import { root } from "./flag-command-helpers.js";

export const LEDGER_ARCHIVE_FLAG = "ledger-archive";

const ENVIRONMENT = "local";

export async function ledgerArchiveOn(
  fs: FileSystem,
  base: string,
): Promise<boolean> {
  if (!(await environments(fs, base)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, base, ENVIRONMENT);
  return overlay.features[LEDGER_ARCHIVE_FLAG] === true;
}

export async function archiveFlagOn(context: CommandContext): Promise<boolean> {
  return ledgerArchiveOn(context.deps.fs, await root(context));
}
