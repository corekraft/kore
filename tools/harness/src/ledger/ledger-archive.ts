import {
  systemClock,
  type ArchiveFiles,
  type Clock,
  type FileSystem,
} from "../runtime/index.js";
import {
  ARCHIVED_KINDS,
  archiveName,
  cutoffMs,
  encodeEntry,
  type ArchiveEntry,
} from "./archive-format.js";
import {
  replaceArchive,
  settle,
  stampOf,
  supersede,
  type ArchiveDeps,
} from "./archive-settle.js";
import {
  asAsync,
  committingPath,
  generationPath,
  historyLines,
  latestArchive,
  readBack,
  snapshot,
  stableRead,
  type Snapshot,
} from "./archive-store.js";
import { ArchiveError } from "./archive-error.js";
import { withAppendLock, withArchiveLock } from "./append-lock.js";
import { history } from "./history.js";
import { parseStoredLine } from "./stored-line.js";

export type { ArchiveDeps } from "./archive-settle.js";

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

const generationToken = (clock: Clock) =>
  `${clock.now().toISOString()}#${Math.random().toString(36).slice(2)}`;

const joinLines = (lines: readonly string[]) =>
  lines.map((line) => `${line}\n`).join("");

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
      throw new ArchiveError(
        `the archive would hold two events at position ${merged[i]?.g}, so nothing was changed; rerun the archive, and if it repeats, report the line at that position`,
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
    throw new ArchiveError(
      "the archive would not give back the ledger's events in order, so nothing was changed; rerun the archive, and if it repeats, report it",
    );
  }
}

async function commitLedger(
  deps: ArchiveDeps,
  ledgerPath: string,
  snap: Snapshot,
  before: () => Promise<void>,
  after: () => Promise<void>,
): Promise<void> {
  const liveNext = `${ledgerPath}.next`;
  await withAppendLock(deps.fs, deps.clock, ledgerPath, async () => {
    await deps.fs.createFile(
      committingPath(ledgerPath),
      deps.clock.now().toISOString(),
    );
    await deps.fs.writeFile(
      generationPath(ledgerPath),
      generationToken(deps.clock),
    );
    await before();
    const tail = await deps.fs.readFrom(ledgerPath, snap.bytes);
    if (tail !== "") {
      await deps.fs.appendFile(liveNext, tail);
    }
    await deps.files.rename(liveNext, ledgerPath);
    await after();
    await deps.fs.writeFile(
      generationPath(ledgerPath),
      generationToken(deps.clock),
    );
    await deps.fs.remove(committingPath(ledgerPath));
  });
}

export function archiveTools(
  deps: ArchiveDeps,
  ledgerPath: string,
  cutoff: string,
  options: { dryRun: boolean },
): Promise<ArchiveReport> {
  return withArchiveLock(deps.fs, deps.clock, ledgerPath, () =>
    archiveLocked(deps, ledgerPath, cutoff, options),
  );
}

async function archiveLocked(
  deps: ArchiveDeps,
  ledgerPath: string,
  cutoff: string,
  options: { dryRun: boolean },
): Promise<ArchiveReport> {
  await settle(deps, ledgerPath, options.dryRun);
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
  await verified(snap, await readBack(deps.files, archiveNext, entries), kept);
  const stamp = stampOf(deps.clock);
  await commitLedger(
    deps,
    ledgerPath,
    snap,
    async () => undefined,
    () => replaceArchive(deps, archive, archiveNext, stamp),
  );
  await supersede(deps, ledgerPath, date, stampOf(deps.clock));
  return report;
}

export function restoreArchive(
  deps: ArchiveDeps,
  ledgerPath: string,
  options: { dryRun: boolean },
): Promise<RestoreReport> {
  return withArchiveLock(deps.fs, deps.clock, ledgerPath, () =>
    restoreLocked(deps, ledgerPath, options),
  );
}

async function restoreLocked(
  deps: ArchiveDeps,
  ledgerPath: string,
  options: { dryRun: boolean },
): Promise<RestoreReport> {
  await settle(deps, ledgerPath, options.dryRun);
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
  await commitLedger(
    deps,
    ledgerPath,
    snap,
    () => deps.files.rename(archive, restoring),
    () => deps.files.rename(restoring, `${archive}.restored-${stamp}`),
  );
  return report;
}

export async function historyText(
  fs: FileSystem,
  files: ArchiveFiles,
  ledgerPath: string,
  clock: Clock = systemClock,
): Promise<string> {
  return stableRead(fs, clock, ledgerPath, async () => {
    if ((await latestArchive(fs, ledgerPath)) === undefined) {
      return fs.readFile(ledgerPath);
    }
    return joinLines(
      historyLines((await snapshot(fs, files, ledgerPath)).slots),
    );
  });
}
