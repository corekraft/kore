import type { Clock, FileSystem } from "../runtime/index.js";
import { ArchiveError } from "./archive-error.js";

export const APPEND_LOCK_STALE_MS = 10_000;
export const ARCHIVE_LOCK_STALE_MS = 15 * 60_000;
const RETRY_MS = 10;
const ATTEMPTS = 1_000;

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code;

type Age = "missing" | "fresh" | "stale";

async function ageOf(
  fs: FileSystem,
  clock: Clock,
  path: string,
  staleMs: number,
): Promise<Age> {
  let text: string;
  try {
    text = await fs.readFile(path);
  } catch (error) {
    if (codeOf(error) === "ENOENT") {
      return "missing";
    }
    throw error;
  }
  const taken = Date.parse(text);
  if (Number.isNaN(taken)) {
    return ageOfFile(fs, clock, path, staleMs);
  }
  return clock.now().getTime() - taken > staleMs ? "stale" : "fresh";
}

async function ageOfFile(
  fs: FileSystem,
  clock: Clock,
  path: string,
  staleMs: number,
): Promise<Age> {
  let modified: number;
  try {
    modified = await fs.mtimeMs(path);
  } catch (error) {
    if (codeOf(error) === "ENOENT") {
      return "missing";
    }
    throw error;
  }
  return clock.now().getTime() - modified > staleMs ? "stale" : "fresh";
}

async function takeOver(
  fs: FileSystem,
  clock: Clock,
  path: string,
  staleMs: number,
): Promise<void> {
  const takeover = `${path}.takeover`;
  try {
    await fs.createFile(takeover, clock.now().toISOString());
  } catch (error) {
    if (codeOf(error) !== "EEXIST") {
      throw error;
    }
    if ((await ageOf(fs, clock, takeover, staleMs)) === "stale") {
      await fs.remove(takeover);
    }
    return;
  }
  try {
    if ((await ageOf(fs, clock, path, staleMs)) === "stale") {
      await fs.remove(path);
    }
  } finally {
    await fs.remove(takeover);
  }
}

async function acquire(
  fs: FileSystem,
  clock: Clock,
  path: string,
  staleMs: number,
): Promise<void> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      await fs.createFile(path, clock.now().toISOString());
      return;
    } catch (error) {
      if (codeOf(error) !== "EEXIST") {
        throw error;
      }
    }
    const age = await ageOf(fs, clock, path, staleMs);
    if (age === "stale") {
      await takeOver(fs, clock, path, staleMs);
    } else if (age === "fresh") {
      await clock.sleep(RETRY_MS);
    }
  }
  throw new ArchiveError(
    `the ledger is held by another write at ${path}; wait for it to finish, or delete that file if no ledger write is running`,
  );
}

export async function withLock<T>(
  fs: FileSystem,
  clock: Clock,
  path: string,
  staleMs: number,
  body: () => Promise<T>,
): Promise<T> {
  await acquire(fs, clock, path, staleMs);
  try {
    return await body();
  } finally {
    await fs.remove(path);
  }
}

export function withAppendLock<T>(
  fs: FileSystem,
  clock: Clock,
  ledgerPath: string,
  body: () => Promise<T>,
): Promise<T> {
  return withLock(
    fs,
    clock,
    `${ledgerPath}.appending`,
    APPEND_LOCK_STALE_MS,
    body,
  );
}

export function withArchiveLock<T>(
  fs: FileSystem,
  clock: Clock,
  ledgerPath: string,
  body: () => Promise<T>,
): Promise<T> {
  return withLock(
    fs,
    clock,
    `${ledgerPath}.archiving`,
    ARCHIVE_LOCK_STALE_MS,
    body,
  );
}
