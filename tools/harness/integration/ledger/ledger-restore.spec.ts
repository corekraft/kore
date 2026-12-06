import { describe, expect, it } from "vitest";
import type { ArchiveFiles } from "../../src/runtime/index.js";
import { MemoryArchiveFiles } from "../../src/testing/index.js";
import { archiveTools, restoreArchive } from "../../src/ledger/index.js";
import {
  ARCHIVE_11_26,
  LEDGER,
  depsOf,
  filesOf,
  fixtureFs,
  keysStarting,
  ledgerOf,
  overriding,
} from "./ledger-archive-support.js";

describe("restore puts every archived event back where it was", () => {
  it("makes the unfiltered list identical to the list before archiving", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const files: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-11-26", {
      dryRun: false,
    });
    const report = await restoreArchive(depsOf(fs, files), LEDGER, {
      dryRun: false,
    });
    expect(report).toMatchObject({ dryRun: false, restored: 2 });
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
  });

  it("keeps the archive file under a name that says it was restored, deleting nothing", async () => {
    const fs = fixtureFs();
    const files: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-11-26", {
      dryRun: false,
    });
    const archived = fs.files.get(ARCHIVE_11_26);
    await restoreArchive(depsOf(fs, files), LEDGER, { dryRun: false });
    expect(fs.files.has(ARCHIVE_11_26)).toBe(false);
    const kept = keysStarting(fs, `${ARCHIVE_11_26}.restored-`);
    expect(kept).toHaveLength(1);
    expect(fs.files.get(kept[0] ?? "")).toBe(archived);
  });

  it("leaves no archive to open, so a later read touches none", async () => {
    const fs = fixtureFs();
    const files = new MemoryArchiveFiles(fs.files);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-11-26", {
      dryRun: false,
    });
    await restoreArchive(depsOf(fs, files), LEDGER, { dryRun: false });
    files.opened.splice(0);
    await ledgerOf(fs, files).list({ kind: "tool.start" });
    await ledgerOf(fs, files).list({});
    expect(files.opened).toEqual([]);
  });
});

describe("a restore interrupted at any step never shows an event twice", () => {
  it("undoes an interrupted restore that had moved the archive aside, on the next run", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const files: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-11-26", {
      dryRun: false,
    });
    const stopped = overriding(files, {
      rename: (from, to) =>
        to === LEDGER
          ? Promise.reject(new Error("power cut"))
          : files.rename(from, to),
    });
    await expect(
      restoreArchive(depsOf(fs, stopped), LEDGER, { dryRun: false }),
    ).rejects.toThrow("power cut");
    await expect(ledgerOf(fs, files).list({})).rejects.toThrow(
      "is still there",
    );
    await restoreArchive(depsOf(fs, files), LEDGER, { dryRun: false });
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
  });

  it("finishes an interrupted restore whose ledger was already replaced, on the next run", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const files: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-11-26", {
      dryRun: false,
    });
    const stopped = overriding(files, {
      rename: (from, to) =>
        from.endsWith(".restoring")
          ? Promise.reject(new Error("power cut"))
          : files.rename(from, to),
    });
    await expect(
      restoreArchive(depsOf(fs, stopped), LEDGER, { dryRun: false }),
    ).rejects.toThrow("power cut");
    await expect(ledgerOf(fs, files).list({})).rejects.toThrow(
      "is still there",
    );
    await restoreArchive(depsOf(fs, files), LEDGER, { dryRun: false });
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
    expect(keysStarting(fs, `${ARCHIVE_11_26}.restored-`)).toHaveLength(1);
    expect(keysStarting(fs, `${ARCHIVE_11_26}.restoring`)).toHaveLength(0);
  });
});

describe("a restore dry run and a restore with nothing archived write nothing", () => {
  it("reports the events a restore would put back and writes no file", async () => {
    const fs = fixtureFs();
    const files: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-11-26", {
      dryRun: false,
    });
    const before = new Map(fs.files);
    const report = await restoreArchive(depsOf(fs, files), LEDGER, {
      dryRun: true,
    });
    expect(report).toMatchObject({ dryRun: true, restored: 2 });
    expect(fs.files).toEqual(before);
  });

  it("reports that nothing is archived and writes nothing", async () => {
    const fs = fixtureFs();
    const before = new Map(fs.files);
    const report = await restoreArchive(depsOf(fs, filesOf(fs)), LEDGER, {
      dryRun: false,
    });
    expect(report).toMatchObject({ dryRun: false, restored: 0 });
    expect(fs.files).toEqual(before);
  });
});
