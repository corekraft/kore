import type { ArchiveFiles } from "../../src/runtime/index.js";
import {
  MemoryArchiveFiles,
  MemoryFileSystem,
} from "../../src/testing/index.js";
import { Ledger, archiveName } from "../../src/ledger/index.js";

export const NOW = "2026-12-05T10:00:00.000Z";
export const LEDGER = "/repo/.kore/state/ledger.jsonl";
export const ARCHIVE_11_26 = archiveName(LEDGER, "2026-11-26");
export const ARCHIVE_12_01 = archiveName(LEDGER, "2026-12-01");

export function fakeClock() {
  return {
    now: () => new Date(NOW),
    sleep: () => Promise.resolve(),
  };
}

export function fakeIds() {
  return { next: () => "gen" };
}

export function stored(
  id: string,
  kind: string,
  occurredAt: string,
  extra: Record<string, unknown> = {},
): string {
  return JSON.stringify({
    schema: 1,
    id,
    source: "claude",
    kind,
    occurredAt,
    recordedAt: occurredAt,
    session: "s1",
    ...(kind.startsWith("tool.") ? { tool: "Bash" } : {}),
    ...(kind === "tool.end" ? { outcome: "success" } : {}),
    ...extra,
  });
}

export const MIXED = [
  stored("a", "session.start", "2026-11-01T00:00:00.000Z"),
  stored("b", "tool.start", "2026-11-02T00:00:00.000Z"),
  stored("c", "session.start", "2026-11-03T00:00:00.000Z"),
  stored("d", "tool.end", "2026-11-04T00:00:00.000Z"),
  stored("e", "tool.start", "2026-11-26T00:00:00.000Z"),
  stored("f", "tool.end", "2026-11-30T00:00:00.000Z"),
  "not json",
];

export function fixtureFs(lines: readonly string[] = MIXED): MemoryFileSystem {
  const fs = new MemoryFileSystem();
  fs.files.set(LEDGER, `${lines.join("\n")}\n`);
  return fs;
}

export function keysStarting(
  fs: { files: Map<string, string> },
  prefix: string,
): string[] {
  return [...fs.files.keys()].filter((key) => key.startsWith(prefix));
}

export function filesOf(fs: MemoryFileSystem): ArchiveFiles {
  return new MemoryArchiveFiles(fs.files);
}

export function overriding(
  files: ArchiveFiles,
  change: Partial<ArchiveFiles>,
): ArchiveFiles {
  return {
    gunzipLines: (path) => files.gunzipLines(path),
    gzipLines: (path, lines) => files.gzipLines(path, lines),
    gzipBytes: (text) => files.gzipBytes(text),
    rename: (from, to) => files.rename(from, to),
    ...change,
  };
}

export function depsOf(
  fs: MemoryFileSystem,
  files: ArchiveFiles = filesOf(fs),
) {
  return { fs, clock: fakeClock(), files };
}

export function ledgerOf(
  fs: MemoryFileSystem,
  files: ArchiveFiles = filesOf(fs),
): Ledger {
  return new Ledger(fs, fakeClock(), fakeIds(), LEDGER, { archives: files });
}

export const LATE = stored("g", "tool.start", "2026-11-10T00:00:00.000Z");

export async function* asLines(
  lines: readonly string[],
): AsyncIterable<string> {
  yield* lines;
}
