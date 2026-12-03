import { join } from "node:path";
import type { Clock, FileSystem } from "../runtime/index.js";
import { DEFAULT_LEDGER } from "./ledger.js";

const STAMP_SUFFIX = ".polled";

export const pollStampPath = (ledgerFile: string): string =>
  `${ledgerFile}${STAMP_SUFFIX}`;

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

export const readSharedPollStamp = (
  fs: FileSystem,
  root: string,
): Promise<Date | undefined> => readPollStamp(fs, join(root, DEFAULT_LEDGER));
