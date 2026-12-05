import { describe, expect, it } from "vitest";
import type { ArchiveFiles } from "../../src/runtime/index.js";
import { MemoryArchiveFiles } from "../../src/testing/index.js";
import { archiveTools, decodeEntry } from "../../src/ledger/index.js";
import {
  ARCHIVE_11_26,
  ARCHIVE_12_01,
  LEDGER,
  MIXED,
  depsOf,
  filesOf,
  fixtureFs,
  keysStarting,
  ledgerOf,
  overriding,
  stored,
} from "./ledger-archive-support.js";

const CUTOFF = "2026-11-26";
const LIVE_AFTER = [
  stored("a", "session.start", "2026-11-01T00:00:00.000Z"),
  stored("c", "session.start", "2026-11-03T00:00:00.000Z"),
  stored("e", "tool.start", "2026-11-26T00:00:00.000Z"),
  stored("f", "tool.end", "2026-11-30T00:00:00.000Z"),
  "not json",
];

function liveLines(fs: { files: Map<string, string> }): string[] {
  return (fs.files.get(LEDGER) ?? "").split("\n").filter((line) => line !== "");
}

function archivedIds(text: string): Array<{ g: number; id: string }> {
  return text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const entry = decodeEntry(line);
      if (entry === undefined) {
        throw new Error(`not an archive entry: ${line}`);
      }
      return { g: entry.g, id: JSON.parse(entry.line).id as string };
    });
}

describe("a dry run reports what the archive would move and writes nothing", () => {
  it("counts the tool events before the cutoff without writing a file", async () => {
    const fs = fixtureFs();
    const before = new Map(fs.files);
    const report = await archiveTools(depsOf(fs), LEDGER, CUTOFF, {
      dryRun: true,
    });
    expect(report).toMatchObject({
      cutoff: CUTOFF,
      dryRun: true,
      moved: 2,
      remaining: 5,
      archive: ARCHIVE_11_26,
    });
    expect(report.movedBytes).toBe(
      Buffer.byteLength(MIXED[1] as string) +
        1 +
        Buffer.byteLength(MIXED[3] as string) +
        1,
    );
    expect(fs.files).toEqual(before);
  });
});

describe("an archive run moves only the tool events older than the cutoff", () => {
  it("keeps every other line in order and records each moved event's place", async () => {
    const fs = fixtureFs();
    await archiveTools(depsOf(fs), LEDGER, CUTOFF, { dryRun: false });
    expect(liveLines(fs)).toEqual(LIVE_AFTER);
    expect(archivedIds(fs.files.get(ARCHIVE_11_26) ?? "")).toEqual([
      { g: 1, id: "b" },
      { g: 3, id: "d" },
    ]);
  });

  it("keeps an event exactly at the cutoff in the ledger", async () => {
    const fs = fixtureFs();
    await archiveTools(depsOf(fs), LEDGER, CUTOFF, { dryRun: false });
    expect(liveLines(fs)).toContain(MIXED[4]);
  });
});

describe("the unfiltered list is the same events in the same order before and after archiving", () => {
  it("returns identical events and skipped count", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const archives: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, archives), LEDGER, CUTOFF, { dryRun: false });
    const after = await ledgerOf(fs, archives).list({});
    expect(after).toEqual(before);
    expect(after.skipped).toBe(1);
    expect(after.events.map((event) => event.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
    ]);
  });

  it("stays identical after a second run with a later cutoff", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const archives: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, archives), LEDGER, CUTOFF, { dryRun: false });
    await archiveTools(depsOf(fs, archives), LEDGER, "2026-12-01", {
      dryRun: false,
    });
    expect(await ledgerOf(fs, archives).list({})).toEqual(before);
    expect(fs.files.has(ARCHIVE_12_01)).toBe(true);
    expect(fs.files.has(ARCHIVE_11_26)).toBe(false);
    expect(keysStarting(fs, `${ARCHIVE_11_26}.superseded-`)).toHaveLength(1);
    expect(liveLines(fs)).toEqual([
      stored("a", "session.start", "2026-11-01T00:00:00.000Z"),
      stored("c", "session.start", "2026-11-03T00:00:00.000Z"),
      "not json",
    ]);
  });
});

describe("an event recorded while the archive is being written is kept", () => {
  it("appends it after the archived run's lines, once", async () => {
    const fs = fixtureFs();
    const ledger = ledgerOf(fs);
    const files: ArchiveFiles = new MemoryArchiveFiles(fs.files);
    const late = overriding(files, {
      gzipLines: async (path, lines) => {
        await ledger.record({
          source: "claude",
          kind: "session.start",
          occurredAt: "2026-11-29T00:00:00.000Z",
          session: "s1",
          id: "late",
        });
        return files.gzipLines(path, lines);
      },
    });
    await archiveTools(depsOf(fs, late), LEDGER, CUTOFF, { dryRun: false });
    const ids = (await ledgerOf(fs, files).list({})).events.map((e) => e.id);
    expect(ids).toEqual(["a", "b", "c", "d", "e", "f", "late"]);
  });
});

describe("a run that fails before it commits changes nothing", () => {
  it("leaves the ledger's events and no archive behind", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const files: ArchiveFiles = new MemoryArchiveFiles(fs.files);
    const broken = overriding(files, {
      gzipLines: () => Promise.reject(new Error("disk full")),
    });
    await expect(
      archiveTools(depsOf(fs, broken), LEDGER, CUTOFF, { dryRun: false }),
    ).rejects.toThrow("disk full");
    expect(fs.files.has(ARCHIVE_11_26)).toBe(false);
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
  });
});

describe("an interrupted run is finished or abandoned by the next run", () => {
  it("finishes the archive when the ledger was already committed", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const files: ArchiveFiles = new MemoryArchiveFiles(fs.files);
    const stopAfterLedger = overriding(files, {
      rename: (from, to) =>
        to === ARCHIVE_11_26
          ? Promise.reject(new Error("power cut"))
          : files.rename(from, to),
    });
    await expect(
      archiveTools(depsOf(fs, stopAfterLedger), LEDGER, CUTOFF, {
        dryRun: false,
      }),
    ).rejects.toThrow("power cut");
    await expect(ledgerOf(fs, files).list({})).rejects.toThrow(
      "is still there",
    );
    await archiveTools(depsOf(fs, files), LEDGER, CUTOFF, { dryRun: false });
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
    expect(fs.files.has(ARCHIVE_11_26)).toBe(true);
  });

  it("abandons the pending ledger when the commit never happened", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const files: ArchiveFiles = new MemoryArchiveFiles(fs.files);
    const stopBeforeLedger = overriding(files, {
      rename: (from, to) =>
        to === LEDGER
          ? Promise.reject(new Error("power cut"))
          : files.rename(from, to),
    });
    await expect(
      archiveTools(depsOf(fs, stopBeforeLedger), LEDGER, CUTOFF, {
        dryRun: false,
      }),
    ).rejects.toThrow("power cut");
    await expect(ledgerOf(fs, files).list({})).rejects.toThrow(
      "is still there",
    );
    await archiveTools(depsOf(fs, files), LEDGER, CUTOFF, { dryRun: false });
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
    expect(fs.files.has(`${LEDGER}.next`)).toBe(false);
    expect(fs.files.has(`${LEDGER}.committing`)).toBe(false);
  });

  it("refuses a second archive run while one holds the archive lock, and changes nothing", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    fs.files.set(`${LEDGER}.archiving`, "2026-12-05T09:59:00.000Z");
    const files: ArchiveFiles = new MemoryArchiveFiles(fs.files);
    await expect(
      archiveTools(depsOf(fs, files), LEDGER, CUTOFF, { dryRun: false }),
    ).rejects.toThrow(`held by another write at ${LEDGER}.archiving`);
    expect(fs.files.has(ARCHIVE_11_26)).toBe(false);
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
  });
});
