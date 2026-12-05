import { describe, expect, it } from "vitest";
import type { ArchiveFiles } from "../../src/runtime/index.js";
import { MemoryArchiveFiles } from "../../src/testing/index.js";
import {
  archiveTools,
  historyText,
  restoreArchive,
} from "../../src/ledger/index.js";
import {
  ARCHIVE_11_26,
  ARCHIVE_12_01,
  LEDGER,
  depsOf,
  filesOf,
  fixtureFs,
  ledgerOf,
  overriding,
} from "./ledger-archive-support.js";

describe("an interrupted recovery never promotes an uncommitted archive", () => {
  it("abandons the pending archive before the pending ledger, so a stop in between cannot commit it", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const files: ArchiveFiles = filesOf(fs);
    const stopBeforeLedger = overriding(files, {
      rename: (from, to) =>
        to === LEDGER
          ? Promise.reject(new Error("power cut"))
          : files.rename(from, to),
    });
    await expect(
      archiveTools(depsOf(fs, stopBeforeLedger), LEDGER, "2026-11-26", {
        dryRun: false,
      }),
    ).rejects.toThrow("power cut");
    const stopInRecovery = overriding(files, {
      rename: (from, to) =>
        from === `${LEDGER}.next` && to.includes(".abandoned-")
          ? Promise.reject(new Error("power cut again"))
          : files.rename(from, to),
    });
    await expect(
      archiveTools(depsOf(fs, stopInRecovery), LEDGER, "2026-11-26", {
        dryRun: false,
      }),
    ).rejects.toThrow("power cut again");
    expect(fs.files.has(`${ARCHIVE_11_26}.next`)).toBe(false);
    expect(fs.files.has(ARCHIVE_11_26)).toBe(false);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-11-26", {
      dryRun: false,
    });
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
  });
});

describe("a stale archive left active beside a newer one is superseded before the next read", () => {
  it("restores the newest archive and leaves no other archive active", async () => {
    const fs = fixtureFs();
    const before = await ledgerOf(fs).list({});
    const files: ArchiveFiles = filesOf(fs);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-11-26", {
      dryRun: false,
    });
    const stopBeforeSupersede = overriding(files, {
      rename: (from, to) =>
        to.includes(".superseded-")
          ? Promise.reject(new Error("power cut"))
          : files.rename(from, to),
    });
    await expect(
      archiveTools(depsOf(fs, stopBeforeSupersede), LEDGER, "2026-12-01", {
        dryRun: false,
      }),
    ).rejects.toThrow("power cut");
    expect(fs.files.has(ARCHIVE_11_26)).toBe(true);
    expect(fs.files.has(ARCHIVE_12_01)).toBe(true);
    await restoreArchive(depsOf(fs, files), LEDGER, { dryRun: false });
    expect(await ledgerOf(fs, files).list({})).toEqual(before);
    expect(fs.files.has(ARCHIVE_11_26)).toBe(false);
    expect(fs.files.has(ARCHIVE_12_01)).toBe(false);
  });
});

describe("the backup copy's history includes the archived events", () => {
  it("returns the whole history in its order, archived events included", async () => {
    const fs = fixtureFs();
    const whole = await ledgerOf(fs).list({});
    const files = new MemoryArchiveFiles(fs.files);
    await archiveTools(depsOf(fs, files), LEDGER, "2026-11-26", {
      dryRun: false,
    });
    const text = await historyText(fs, files, LEDGER);
    const ids = text
      .split("\n")
      .filter((line) => line !== "" && line !== "not json")
      .map((line) => (JSON.parse(line) as { id?: string }).id);
    expect(ids.slice(0, 6)).toEqual(whole.events.map((e) => e.id));
  });
});
