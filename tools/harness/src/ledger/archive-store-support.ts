import { vi } from "vitest";
import type { ArchiveFiles } from "../runtime/index.js";
import {
  archiveDate,
  archiveName,
  type ArchiveEntry,
} from "./archive-format.js";
import { history, type Slot } from "./history.js";
import { fakeFileSystem, withCode } from "./ledger-support.js";

export const DIR = "/repo/.kore/state";
export const LEDGER = `${DIR}/ledger.jsonl`;
export const COMMITTING = `${LEDGER}.committing`;
export const archiveOf = (date: string) =>
  `${DIR}/ledger.archive-${date}.jsonl.gz`;

export const entry = (g: number, line: string): ArchiveEntry => ({
  g,
  kind: "tool.start",
  occurredAt: "2026-11-26T03:00:00.000Z",
  line,
});

export async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of items) {
    out.push(item);
  }
  return out;
}

export function filesHolding(
  files: Record<string, string>,
): ReturnType<typeof fakeFileSystem> {
  const fs = fakeFileSystem();
  fs.readFile.mockImplementation((path) => {
    if (path in files) {
      return Promise.resolve(files[path] as string);
    }
    return Promise.reject(withCode("ENOENT", `${path} is missing`));
  });
  fs.exists.mockImplementation((path) => Promise.resolve(path in files));
  return fs;
}

export function archiveFiles(lines: string[]) {
  const files = {
    gunzipLines: vi.fn<ArchiveFiles["gunzipLines"]>(),
    gzipLines: vi.fn<ArchiveFiles["gzipLines"]>(),
    gzipBytes: vi.fn<ArchiveFiles["gzipBytes"]>(),
    rename: vi.fn<ArchiveFiles["rename"]>(),
  };
  files.gunzipLines.mockImplementation(async function* () {
    yield* lines;
  });
  return files;
}

export function directoryHolds(names: string[]): string[] {
  vi.mocked(archiveDate).mockImplementation(
    (_ledgerPath, name) =>
      /^ledger\.archive-(\d{4}-\d{2}-\d{2})\.jsonl\.gz$/.exec(name)?.[1],
  );
  vi.mocked(archiveName).mockImplementation((_ledgerPath, date) =>
    archiveOf(date),
  );
  return names;
}

export function historyYields(slots: Slot<ArchiveEntry>[]): void {
  vi.mocked(history).mockImplementation(async function* () {
    yield* slots;
  });
}
