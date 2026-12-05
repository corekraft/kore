import { dirname } from "node:path";
import type { ArchiveFiles, Clock, FileSystem } from "../runtime/index.js";
import {
  archiveDate,
  archiveName,
  decodeEntry,
  encodeEntry,
  type ArchiveEntry,
} from "./archive-format.js";
import { ArchiveError } from "./archive-error.js";
import { history, type Placed, type Slot } from "./history.js";

export interface Located {
  readonly path: string;
  readonly date: string;
}

export async function* asAsync<T>(items: readonly T[]): AsyncIterable<T> {
  yield* items;
}

export async function listing(fs: FileSystem, dir: string): Promise<string[]> {
  try {
    return await fs.readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export async function latestArchive(
  fs: FileSystem,
  ledgerPath: string,
): Promise<Located | undefined> {
  const dates = (await listing(fs, dirname(ledgerPath)))
    .map((name) => archiveDate(ledgerPath, name))
    .filter((date): date is string => date !== undefined)
    .sort();
  const date = dates.at(-1);
  return date === undefined
    ? undefined
    : { path: archiveName(ledgerPath, date), date };
}

export function decodeArchiveLine(path: string, text: string): ArchiveEntry {
  const entry = decodeEntry(text);
  if (entry === undefined) {
    throw new ArchiveError(
      `archive ${path} holds a line that is not an archived event, so it is damaged; do not edit it by hand, and report it with the copy that holds the ledger's backup`,
    );
  }
  return entry;
}

const COMMIT_ATTEMPTS = 50;
const COMMIT_RETRY_MS = 20;

export function committingPath(ledgerPath: string): string {
  return `${ledgerPath}.committing`;
}

export async function waitForCommit(
  fs: FileSystem,
  clock: Clock,
  ledgerPath: string,
): Promise<void> {
  const marker = committingPath(ledgerPath);
  for (let attempt = 0; attempt < COMMIT_ATTEMPTS; attempt += 1) {
    if (!(await fs.exists(marker))) {
      return;
    }
    await clock.sleep(COMMIT_RETRY_MS);
  }
  throw new ArchiveError(
    `the stage ledger is in the middle of an archive or restore, or one was interrupted (${marker} is still there); finish it with harness ledger restore, or harness ledger archive <date>, then rerun this read`,
  );
}

export async function readArchive(
  files: ArchiveFiles,
  path: string,
): Promise<ArchiveEntry[]> {
  const entries: ArchiveEntry[] = [];
  for await (const text of files.gunzipLines(path)) {
    entries.push(decodeArchiveLine(path, text));
  }
  return entries;
}

export async function readLedgerText(
  fs: FileSystem,
  ledgerPath: string,
): Promise<string> {
  try {
    return await fs.readFile(ledgerPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return "";
    }
    throw error;
  }
}

export interface Snapshot {
  readonly bytes: number;
  readonly lines: readonly string[];
  readonly archive: Located | undefined;
  readonly entries: readonly ArchiveEntry[];
  readonly slots: readonly Slot<ArchiveEntry>[];
}

export function generationPath(ledgerPath: string): string {
  return `${ledgerPath}.generation`;
}

export async function generationOf(
  fs: FileSystem,
  ledgerPath: string,
): Promise<string> {
  try {
    return await fs.readFile(generationPath(ledgerPath));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return "";
    }
    throw error;
  }
}

const READ_ATTEMPTS = 50;

async function overlapped(
  fs: FileSystem,
  ledgerPath: string,
  before: string,
): Promise<boolean> {
  return (
    (await generationOf(fs, ledgerPath)) !== before ||
    (await fs.exists(committingPath(ledgerPath)))
  );
}

export async function stableRead<T>(
  fs: FileSystem,
  clock: Clock,
  ledgerPath: string,
  read: () => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < READ_ATTEMPTS; attempt += 1) {
    await waitForCommit(fs, clock, ledgerPath);
    const before = await generationOf(fs, ledgerPath);
    let value: T;
    try {
      value = await read();
    } catch (error) {
      if (!(await overlapped(fs, ledgerPath, before))) {
        throw error;
      }
      await clock.sleep(COMMIT_RETRY_MS);
      continue;
    }
    if (!(await overlapped(fs, ledgerPath, before))) {
      return value;
    }
    await clock.sleep(COMMIT_RETRY_MS);
  }
  throw new ArchiveError(
    `the stage ledger changed on every attempt to read it, because archive or restore commits kept landing; rerun the read, and if it repeats, finish any interrupted run with harness ledger restore`,
  );
}

export async function readBack(
  files: ArchiveFiles,
  path: string,
  expected: readonly ArchiveEntry[],
): Promise<ArchiveEntry[]> {
  let written: ArchiveEntry[];
  try {
    written = await readArchive(files, path);
  } catch (error) {
    throw new ArchiveError(
      `the archive written to ${path} could not be read back from disk (${(error as Error).message}), so nothing was changed; rerun the archive, and if it repeats, report it`,
    );
  }
  const same =
    written.length === expected.length &&
    written.every(
      (entry, i) =>
        encodeEntry(entry) === encodeEntry(expected[i] as ArchiveEntry),
    );
  if (!same) {
    throw new ArchiveError(
      `the archive written to ${path} does not hold the events being moved when read back from disk, so nothing was changed; rerun the archive, and if it repeats, report it`,
    );
  }
  return written;
}

export function linesOf(text: string): string[] {
  return text.split("\n").filter((line) => line !== "");
}

export async function snapshot(
  fs: FileSystem,
  files: ArchiveFiles,
  ledgerPath: string,
): Promise<Snapshot> {
  const text = await readLedgerText(fs, ledgerPath);
  const complete = text.slice(0, text.lastIndexOf("\n") + 1);
  const archive = await latestArchive(fs, ledgerPath);
  const entries =
    archive === undefined ? [] : await readArchive(files, archive.path);
  const lines = linesOf(complete);
  const placed: Placed<ArchiveEntry>[] = entries.map((entry) => ({
    position: entry.g,
    item: entry,
  }));
  const slots: Slot<ArchiveEntry>[] = [];
  for await (const slot of history(asAsync(placed), asAsync(lines))) {
    slots.push(slot);
  }
  return {
    bytes: Buffer.byteLength(complete),
    lines,
    archive,
    entries,
    slots,
  };
}

export function historyLines(slots: readonly Slot<ArchiveEntry>[]): string[] {
  return slots.map((slot) =>
    slot.from === "archive" ? slot.item.line : slot.line,
  );
}
