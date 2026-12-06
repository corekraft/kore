import { dirname, join } from "node:path";
import type { ArchiveFiles, Clock, FileSystem } from "../runtime/index.js";
import { archiveDate, archiveName } from "./archive-format.js";
import {
  committingPath,
  latestArchive,
  listing,
  waitForCommit,
} from "./archive-store.js";

export interface ArchiveDeps {
  readonly fs: FileSystem;
  readonly clock: Clock;
  readonly files: ArchiveFiles;
}

export const stampOf = (clock: Clock) =>
  clock.now().toISOString().replace(/[:.]/g, "-");

export async function supersede(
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

export async function replaceArchive(
  deps: ArchiveDeps,
  archive: string,
  from: string,
  stamp: string,
): Promise<void> {
  if (await deps.fs.exists(archive)) {
    await deps.files.rename(archive, `${archive}.superseded-${stamp}`);
  }
  await deps.files.rename(from, archive);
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

export async function settle(
  deps: ArchiveDeps,
  ledgerPath: string,
  dryRun: boolean,
): Promise<void> {
  if (dryRun) {
    await waitForCommit(deps.fs, deps.clock, ledgerPath);
  } else {
    await finishPending(deps, ledgerPath);
  }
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
    for (const { path } of pendingNext) {
      await deps.files.rename(path, `${path}.abandoned-${stamp}`);
    }
    for (const { path, date } of restoring) {
      await replaceArchive(deps, archiveName(ledgerPath, date), path, stamp);
    }
    await deps.files.rename(liveNext, `${liveNext}.abandoned-${stamp}`);
  } else {
    for (const { path, date } of pendingNext) {
      await replaceArchive(deps, archiveName(ledgerPath, date), path, stamp);
    }
    for (const { path, date } of restoring) {
      await deps.files.rename(
        path,
        `${archiveName(ledgerPath, date)}.restored-${stamp}`,
      );
    }
  }
  const latest = await latestArchive(deps.fs, ledgerPath);
  if (latest !== undefined) {
    await supersede(deps, ledgerPath, latest.date, stamp);
  }
  await deps.fs.remove(committingPath(ledgerPath));
}
