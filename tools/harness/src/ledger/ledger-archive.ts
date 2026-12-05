import { dirname, join } from "node:path";
import type { ArchiveFiles, Clock, FileSystem } from "../runtime/index.js";
import {
  ARCHIVED_KINDS,
  archiveDate,
  archiveName,
  cutoffMs,
  encodeEntry,
  type ArchiveEntry,
} from "./archive-format.js";
import {
  asAsync,
  historyLines,
  latestArchive,
  listing,
  snapshot,
  type Snapshot,
} from "./archive-store.js";
import { withAppendLock } from "./append-lock.js";
import { history } from "./history.js";
import { parseStoredLine } from "./stored-line.js";

export interface ArchiveDeps {
  readonly fs: FileSystem;
  readonly clock: Clock;
  readonly files: ArchiveFiles;
}

export interface ArchiveReport {
  readonly cutoff: string;
  readonly dryRun: boolean;
  readonly archive: string;
  readonly moved: number;
  readonly movedBytes: number;
  readonly remaining: number;
  readonly ledgerBytesBefore: number;
  readonly ledgerBytes: number;
  readonly archived: number;
  readonly archiveBytes: number;
}

export interface RestoreReport {
  readonly dryRun: boolean;
  readonly archive: string | undefined;
  readonly restored: number;
  readonly ledgerBytesBefore: number;
  readonly ledgerBytes: number;
}

const bytes = (text: string) => Buffer.byteLength(text);

const joinLines = (lines: readonly string[]) =>
  lines.map((line) => `${line}\n`).join("");

const stampOf = (clock: Clock) =>
  clock.now().toISOString().replace(/[:.]/g, "-");

interface Split {
  readonly moved: ArchiveEntry[];
  readonly movedBytes: number;
  readonly kept: string[];
}

function splitByCutoff(snap: Snapshot, cutoff: string): Split {
  const limit = cutoffMs(cutoff);
  const positions = snap.slots.flatMap((slot) =>
    slot.from === "live" ? [slot.position] : [],
  );
  const moved: ArchiveEntry[] = [];
  const kept: string[] = [];
  let movedBytes = 0;
  snap.lines.forEach((line, i) => {
    const event = parseStoredLine(line);
    if (
      event !== undefined &&
      ARCHIVED_KINDS.includes(event.kind) &&
      Date.parse(event.occurredAt) < limit
    ) {
      moved.push({
        g: positions[i] as number,
        kind: event.kind,
        occurredAt: event.occurredAt,
        line,
      });
      movedBytes += bytes(line) + 1;
    } else {
      kept.push(line);
    }
  });
  return { moved, movedBytes, kept };
}

function byPosition(
  kept: readonly ArchiveEntry[],
  added: readonly ArchiveEntry[],
): ArchiveEntry[] {
  const merged = [...kept, ...added].sort((a, b) => a.g - b.g);
  for (let i = 1; i < merged.length; i += 1) {
    if (merged[i - 1]?.g === merged[i]?.g) {
      throw new Error(
        `archive would hold two events at position ${merged[i]?.g}; nothing was changed`,
      );
    }
  }
  return merged;
}

async function verified(
  snap: Snapshot,
  entries: readonly ArchiveEntry[],
  remaining: readonly string[],
): Promise<void> {
  const after: string[] = [];
  const placed = entries.map((entry) => ({ position: entry.g, item: entry }));
  for await (const slot of history(asAsync(placed), asAsync(remaining))) {
    after.push(slot.from === "archive" ? slot.item.line : slot.line);
  }
  const before = historyLines(snap.slots);
  if (
    before.length !== after.length ||
    before.some((line, i) => line !== after[i])
  ) {
    throw new Error(
      "the archive would not give back the ledger's events in order; nothing was changed",
    );
  }
}

async function supersede(
  deps: ArchiveDeps,
  ledgerPath: string,
  keep: string,
  stamp: string,
): Promise<void> {
  const dir = dirname(ledgerPath);
  for (const name of await listing(deps.fs, dir)) {
    const date = archiveDate(ledgerPath, name);
    if (date !== undefined && date !== keep) {
      const path = join(dir, name);
      await deps.files.rename(path, `${path}.superseded-${stamp}`);
    }
  }
}

async function commitLedger(
  deps: ArchiveDeps,
  ledgerPath: string,
  snap: Snapshot,
  finish: () => Promise<void>,
): Promise<void> {
  const liveNext = `${ledgerPath}.next`;
  await withAppendLock(deps.fs, deps.clock, ledgerPath, async () => {
    const tail = await deps.fs.readFrom(ledgerPath, snap.bytes);
    if (tail !== "") {
      await deps.fs.appendFile(liveNext, tail);
    }
    await deps.files.rename(liveNext, ledgerPath);
    await finish();
  });
}

export async function archiveTools(
  deps: ArchiveDeps,
  ledgerPath: string,
  cutoff: string,
  options: { dryRun: boolean },
): Promise<ArchiveReport> {
  if (!options.dryRun) {
    await finishPending(deps, ledgerPath);
  }
  const snap = await snapshot(deps.fs, deps.files, ledgerPath);
  const { moved, movedBytes, kept } = splitByCutoff(snap, cutoff);
  const date =
    snap.archive === undefined || snap.archive.date < cutoff
      ? cutoff
      : snap.archive.date;
  const archive = archiveName(ledgerPath, date);
  const entries = byPosition(snap.entries, moved);
  await verified(snap, entries, kept);
  const remainingText = joinLines(kept);
  const report: ArchiveReport = {
    cutoff,
    dryRun: options.dryRun,
    archive,
    moved: moved.length,
    movedBytes,
    remaining: kept.length,
    ledgerBytesBefore: snap.bytes,
    ledgerBytes: bytes(remainingText),
    archived: entries.length,
    archiveBytes: deps.files.gzipBytes(
      joinLines(entries.map((entry) => encodeEntry(entry))),
    ),
  };
  if (options.dryRun || moved.length === 0) {
    return report;
  }
  const archiveNext = `${archive}.next`;
  await deps.fs.writeFile(`${ledgerPath}.next`, remainingText);
  await deps.files.gzipLines(
    archiveNext,
    asAsync(entries.map((entry) => encodeEntry(entry))),
  );
  await commitLedger(deps, ledgerPath, snap, () =>
    deps.files.rename(archiveNext, archive),
  );
  await supersede(deps, ledgerPath, date, stampOf(deps.clock));
  return report;
}

export async function restoreArchive(
  deps: ArchiveDeps,
  ledgerPath: string,
  options: { dryRun: boolean },
): Promise<RestoreReport> {
  if (!options.dryRun) {
    await finishPending(deps, ledgerPath);
  }
  const snap = await snapshot(deps.fs, deps.files, ledgerPath);
  const archive = snap.archive?.path;
  const text = joinLines(historyLines(snap.slots));
  const report: RestoreReport = {
    dryRun: options.dryRun,
    archive,
    restored: snap.entries.length,
    ledgerBytesBefore: snap.bytes,
    ledgerBytes: bytes(text),
  };
  if (options.dryRun || archive === undefined) {
    return report;
  }
  const restoring = `${archive}.restoring`;
  const stamp = stampOf(deps.clock);
  await deps.fs.writeFile(`${ledgerPath}.next`, text);
  await deps.files.rename(archive, restoring);
  await commitLedger(deps, ledgerPath, snap, () =>
    deps.files.rename(restoring, `${archive}.restored-${stamp}`),
  );
  return report;
}

export async function historyText(
  fs: FileSystem,
  files: ArchiveFiles,
  ledgerPath: string,
): Promise<string> {
  if ((await latestArchive(fs, ledgerPath)) === undefined) {
    return fs.readFile(ledgerPath);
  }
  return joinLines(historyLines((await snapshot(fs, files, ledgerPath)).slots));
}

async function suffixed(
  deps: ArchiveDeps,
  ledgerPath: string,
  suffix: string,
): Promise<{ path: string; date: string }[]> {
  const dir = dirname(ledgerPath);
  const found: { path: string; date: string }[] = [];
  for (const name of await listing(deps.fs, dir)) {
    if (name.endsWith(suffix)) {
      const date = archiveDate(ledgerPath, name.slice(0, -suffix.length));
      if (date !== undefined) {
        found.push({ path: join(dir, name), date });
      }
    }
  }
  return found;
}

export async function finishPending(
  deps: ArchiveDeps,
  ledgerPath: string,
): Promise<void> {
  const stamp = stampOf(deps.clock);
  const liveNext = `${ledgerPath}.next`;
  const pendingNext = await suffixed(deps, ledgerPath, ".next");
  const restoring = await suffixed(deps, ledgerPath, ".restoring");
  if (await deps.fs.exists(liveNext)) {
    await deps.files.rename(liveNext, `${liveNext}.abandoned-${stamp}`);
    for (const { path } of pendingNext) {
      await deps.files.rename(path, `${path}.abandoned-${stamp}`);
    }
    for (const { path, date } of restoring) {
      await deps.files.rename(path, archiveName(ledgerPath, date));
    }
    return;
  }
  for (const { path, date } of pendingNext) {
    await deps.files.rename(path, archiveName(ledgerPath, date));
    await supersede(deps, ledgerPath, date, stamp);
  }
  for (const { path, date } of restoring) {
    await deps.files.rename(
      path,
      `${archiveName(ledgerPath, date)}.restored-${stamp}`,
    );
  }
}
