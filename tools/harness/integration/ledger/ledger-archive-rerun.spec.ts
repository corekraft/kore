import { describe, expect, it } from "vitest";
import type { ArchiveFiles } from "../../src/runtime/index.js";
import { MemoryArchiveFiles } from "../../src/testing/index.js";
import { archiveTools, restoreArchive } from "../../src/ledger/index.js";
import {
  ARCHIVE_11_26,
  LATE,
  LEDGER,
  MIXED,
  asLines,
  depsOf,
  filesOf,
  fixtureFs,
  keysStarting,
  ledgerOf,
  overriding,
} from "./ledger-archive-support.js";

const CUTOFF = "2026-11-26";

describe("an archive is read back from disk and checked before the ledger is replaced", () => {
  it("leaves the ledger byte for byte unchanged when the archive on disk is one event short", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const original = fs.files.get(LEDGER);
    const files: ArchiveFiles = new MemoryArchiveFiles(fs.files);
    const oneShort = overriding(files, {
      gzipLines: async (path, lines) => {
        const all: string[] = [];
        for await (const line of lines) {
          all.push(line);
        }
        return files.gzipLines(path, asLines(all.slice(0, -1)));
      },
    });
    await expect(
      archiveTools(depsOf(fs, oneShort), LEDGER, CUTOFF, { dryRun: false }),
    ).rejects.toThrow("read back from disk");
    expect(fs.files.get(LEDGER)).toBe(original);
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
  });

  it("leaves the ledger byte for byte unchanged when the archive on disk is not an archive", async () => {
    const fs = fixtureFs();
    const original = fs.files.get(LEDGER);
    const files: ArchiveFiles = new MemoryArchiveFiles(fs.files);
    const garbled = overriding(files, {
      gzipLines: (path) => files.gzipLines(path, asLines(["not an archive"])),
    });
    await expect(
      archiveTools(depsOf(fs, garbled), LEDGER, CUTOFF, { dryRun: false }),
    ).rejects.toThrow("read back from disk");
    expect(fs.files.get(LEDGER)).toBe(original);
  });
});

describe("a later run never overwrites or shortens an archive, and every event stays restorable", () => {
  it("keeps the first run's archive under a superseded name when a second run for the same date adds an event", async () => {
    const fs = fixtureFs();
    const files: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, files), LEDGER, CUTOFF, { dryRun: false });
    const first = fs.files.get(ARCHIVE_11_26);
    fs.files.set(LEDGER, `${fs.files.get(LEDGER)}${LATE}\n`);
    await archiveTools(depsOf(fs, files), LEDGER, CUTOFF, { dryRun: false });
    const kept = keysStarting(fs, `${ARCHIVE_11_26}.superseded-`);
    expect(kept).toHaveLength(1);
    expect(fs.files.get(kept[0] ?? "")).toBe(first);
    await restoreArchive(depsOf(fs, files), LEDGER, { dryRun: false });
    expect(await ledgerOf(fs, files).list({})).toEqual(
      await ledgerOf(fixtureFs([...MIXED, LATE])).list({}),
    );
  });

  it("keeps every event restorable when an earlier cutoff runs after a later one for the same archive", async () => {
    const fs = fixtureFs();
    const files: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-12-01", {
      dryRun: false,
    });
    fs.files.set(LEDGER, `${fs.files.get(LEDGER)}${LATE}\n`);
    await archiveTools(depsOf(fs, files), LEDGER, CUTOFF, { dryRun: false });
    await restoreArchive(depsOf(fs, files), LEDGER, { dryRun: false });
    expect(await ledgerOf(fs, files).list({})).toEqual(
      await ledgerOf(fixtureFs([...MIXED, LATE])).list({}),
    );
  });

  it("finishes an interrupted second run for one date without overwriting the first archive", async () => {
    const fs = fixtureFs();
    const files: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, files), LEDGER, CUTOFF, { dryRun: false });
    const first = fs.files.get(ARCHIVE_11_26);
    fs.files.set(LEDGER, `${fs.files.get(LEDGER)}${LATE}\n`);
    const powerCut = overriding(files, {
      rename: (from, to) =>
        from === ARCHIVE_11_26
          ? Promise.reject(new Error("power cut"))
          : files.rename(from, to),
    });
    await expect(
      archiveTools(depsOf(fs, powerCut), LEDGER, CUTOFF, { dryRun: false }),
    ).rejects.toThrow("power cut");
    expect(fs.files.get(ARCHIVE_11_26)).toBe(first);
    await archiveTools(depsOf(fs, files), LEDGER, CUTOFF, { dryRun: false });
    const kept = keysStarting(fs, `${ARCHIVE_11_26}.superseded-`);
    expect(kept).toHaveLength(1);
    expect(fs.files.get(kept[0] ?? "")).toBe(first);
    await restoreArchive(depsOf(fs, files), LEDGER, { dryRun: false });
    expect(await ledgerOf(fs, files).list({})).toEqual(
      await ledgerOf(fixtureFs([...MIXED, LATE])).list({}),
    );
  });
});
