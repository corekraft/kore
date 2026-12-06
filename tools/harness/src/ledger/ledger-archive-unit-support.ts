import { vi, type Mock } from "vitest";
import {
  archiveName,
  cutoffMs,
  encodeEntry,
  type ArchiveEntry,
} from "./archive-format.js";
import { stampOf, type ArchiveDeps } from "./archive-settle.js";
import {
  asAsync,
  committingPath,
  generationPath,
  historyLines,
  type Located,
  type Snapshot,
} from "./archive-store.js";
import { withAppendLock, withArchiveLock } from "./append-lock.js";
import { history, type Slot } from "./history.js";
import { parseStoredLine } from "./stored-line.js";
import {
  fakeClock,
  fakeFileSystem,
  type FakeFileSystem,
} from "./ledger-support.js";

export const DIR = "/repo/.kore/state";
export const LEDGER = `${DIR}/ledger.jsonl`;
export const NEXT = `${LEDGER}.next`;
export const NOW = "2026-12-05T10:00:00.000Z";
export const STAMP = "2026-12-05T10-00-00-000Z";
export const CUTOFF = "2026-11-26";

export const archiveOf = (date: string) =>
  `${DIR}/ledger.archive-${date}.jsonl.gz`;

export function storedLine(
  kind: string,
  occurredAt: string,
  id: string,
): string {
  return JSON.stringify({ kind, occurredAt, id });
}

export function entry(g: number, line: string): ArchiveEntry {
  return {
    g,
    kind: "tool.start",
    occurredAt: "2026-11-20T00:00:00.000Z",
    line,
  };
}

type Files = ArchiveDeps["files"];

export interface Harness {
  deps: ArchiveDeps;
  fs: FakeFileSystem;
  files: {
    gunzipLines: Mock<Files["gunzipLines"]>;
    gzipLines: Mock<Files["gzipLines"]>;
    gzipBytes: Mock<Files["gzipBytes"]>;
    rename: Mock<Files["rename"]>;
  };
}

export function harness(): Harness {
  const fs = fakeFileSystem();
  fs.readFrom.mockResolvedValue("");
  const files = {
    gunzipLines: vi.fn<Files["gunzipLines"]>(),
    gzipLines: vi.fn<Files["gzipLines"]>(() => Promise.resolve()),
    gzipBytes: vi.fn<Files["gzipBytes"]>(() => 99),
    rename: vi.fn<Files["rename"]>(() => Promise.resolve()),
  };
  const deps = { fs, clock: fakeClock(NOW), files } as unknown as ArchiveDeps;
  return { deps, fs, files };
}

export function passThroughCollaborators(): void {
  vi.mocked(asAsync).mockImplementation(async function* (items) {
    yield* items;
  });
  vi.mocked(committingPath).mockImplementation((path) => `${path}.committing`);
  vi.mocked(generationPath).mockImplementation((path) => `${path}.generation`);
  vi.mocked(historyLines).mockImplementation((slots) =>
    slots.map((slot) => (slot.from === "archive" ? slot.item.line : slot.line)),
  );
  vi.mocked(archiveName).mockImplementation((_path, date) => archiveOf(date));
  vi.mocked(cutoffMs).mockImplementation((date) =>
    Date.parse(`${date}T00:00:00.000Z`),
  );
  vi.mocked(encodeEntry).mockImplementation(
    (item) => `${item.g}\t${item.line}`,
  );
  vi.mocked(parseStoredLine).mockImplementation((line) => JSON.parse(line));
  vi.mocked(stampOf).mockReturnValue(STAMP);
  vi.mocked(withArchiveLock).mockImplementation((_fs, _clock, _path, body) =>
    body(),
  );
  vi.mocked(withAppendLock).mockImplementation((_fs, _clock, _path, body) =>
    body(),
  );
}

export function historyYields(slots: readonly Slot<ArchiveEntry>[]): void {
  vi.mocked(history).mockImplementation(async function* () {
    yield* slots;
  });
}

export function snapshotOf(
  lines: string[],
  options: { archive?: Located; entries?: ArchiveEntry[] } = {},
): Snapshot {
  const entries = options.entries ?? [];
  const slots: Slot<ArchiveEntry>[] = [
    ...entries.map((item) => ({
      from: "archive" as const,
      position: item.g,
      item,
    })),
    ...lines.map((line, i) => ({
      from: "live" as const,
      position: entries.length + i,
      line,
    })),
  ];
  return {
    bytes: Buffer.byteLength(lines.map((line) => `${line}\n`).join("")),
    lines,
    archive: options.archive,
    entries,
    slots,
  };
}
