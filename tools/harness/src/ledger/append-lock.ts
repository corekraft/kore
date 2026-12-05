import type { Clock, FileSystem } from "../runtime/index.js";

export const APPEND_LOCK_STALE_MS = 10_000;
const RETRY_MS = 10;
const ATTEMPTS = 1_000;

const isExists = (error: unknown) =>
  (error as NodeJS.ErrnoException).code === "EEXIST";

async function isStale(
  fs: FileSystem,
  clock: Clock,
  path: string,
): Promise<boolean> {
  const taken = Date.parse(await fs.readFile(path).catch(() => ""));
  return (
    Number.isNaN(taken) || clock.now().getTime() - taken > APPEND_LOCK_STALE_MS
  );
}

async function acquire(
  fs: FileSystem,
  clock: Clock,
  path: string,
): Promise<void> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      await fs.createFile(path, clock.now().toISOString());
      return;
    } catch (error) {
      if (!isExists(error)) {
        throw error;
      }
    }
    if (await isStale(fs, clock, path)) {
      await fs.remove(path);
    } else {
      await clock.sleep(RETRY_MS);
    }
  }
  throw new Error(
    `the ledger is held by another write at ${path}; wait for it to finish, or delete that file if no ledger write is running`,
  );
}

export async function withAppendLock<T>(
  fs: FileSystem,
  clock: Clock,
  ledgerPath: string,
  body: () => Promise<T>,
): Promise<T> {
  const path = `${ledgerPath}.appending`;
  await acquire(fs, clock, path);
  try {
    return await body();
  } finally {
    await fs.remove(path);
  }
}
