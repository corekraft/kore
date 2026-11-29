// The freshness stamp a finished scheduled ledger poll (`ledger poll-github --every`) leaves beside
// the ledger (#2408): the time the poll finished, so a session start can see that a scheduled poll
// ran lately and skip its own. The ledger is append-only, so the stamp is a separate file, written
// only by a scheduled poll that succeeded; a one-shot poll writes none (#2459).
import { join } from "node:path";
import type { Clock, FileSystem } from "../runtime/index.js";
import { DEFAULT_LEDGER } from "./ledger.js";

const STAMP_SUFFIX = ".polled";

/** The stamp file beside a ledger file. */
export const pollStampPath = (ledgerFile: string): string =>
  `${ledgerFile}${STAMP_SUFFIX}`;

/** Records the time a scheduled poll of `ledgerFile` finished, as an ISO 8601 UTC time. */
export async function writePollStamp(
  fs: FileSystem,
  clock: Clock,
  ledgerFile: string,
): Promise<void> {
  await fs.writeFile(
    pollStampPath(ledgerFile),
    `${clock.now().toISOString()}\n`,
  );
}

/** The time of the last stamp, or undefined when there is none or it is not a time. */
export async function readPollStamp(
  fs: FileSystem,
  ledgerFile: string,
): Promise<Date | undefined> {
  const path = pollStampPath(ledgerFile);
  if (!(await fs.exists(path))) {
    return undefined;
  }
  const time = Date.parse((await fs.readFile(path)).trim());
  return Number.isNaN(time) ? undefined : new Date(time);
}

/** The stamp of the shared ledger under a main checkout root (the one every worktree polls). */
export const readSharedPollStamp = (
  fs: FileSystem,
  root: string,
): Promise<Date | undefined> => readPollStamp(fs, join(root, DEFAULT_LEDGER));
