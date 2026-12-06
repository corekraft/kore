import { describe, expect, it, vi } from "vitest";
import type { ArchiveFiles } from "../runtime/index.js";
import { archiveDate, archiveName } from "./archive-format.js";
import {
  committingPath,
  latestArchive,
  listing,
  waitForCommit,
} from "./archive-store.js";
import {
  finishPending,
  replaceArchive,
  settle,
  stampOf,
  supersede,
  type ArchiveDeps,
} from "./archive-settle.js";
import { fakeClock, fakeFileSystem } from "./ledger-support.js";

vi.mock("./archive-format.js");
vi.mock("./archive-store.js");

const DIR = "/repo/.kore/state";
const LEDGER = `${DIR}/ledger.jsonl`;
const LIVE_NEXT = `${LEDGER}.next`;
const NOW = "2026-12-05T10:00:00.000Z";
const STAMP = "2026-12-05T10-00-00-000Z";

const archiveOf = (date: string) => `${DIR}/ledger.archive-${date}.jsonl.gz`;

function harness() {
  const fs = fakeFileSystem();
  const clock = fakeClock(NOW);
  const files = {
    gunzipLines: vi.fn<ArchiveFiles["gunzipLines"]>(),
    gzipLines: vi.fn<ArchiveFiles["gzipLines"]>(),
    gzipBytes: vi.fn<ArchiveFiles["gzipBytes"]>(),
    rename: vi.fn<ArchiveFiles["rename"]>(() => Promise.resolve()),
  };
  const deps = { fs, clock, files } as unknown as ArchiveDeps;
  return { deps, fs, files };
}

function directoryHolds(names: string[]) {
  vi.mocked(listing).mockResolvedValue(names);
  vi.mocked(archiveDate).mockImplementation(
    (_ledgerPath, name) =>
      /^ledger\.archive-(\d{4}-\d{2}-\d{2})\.jsonl\.gz$/.exec(name)?.[1],
  );
  vi.mocked(archiveName).mockImplementation((_ledgerPath, date) =>
    archiveOf(date),
  );
  vi.mocked(committingPath).mockImplementation((path) => `${path}.committing`);
}

describe("stampOf turns the clock's time into a file-name stamp", () => {
  it("replaces the colons and the dot of an ISO time with dashes", () => {
    expect(stampOf(fakeClock("2026-12-05T10:20:30.456Z"))).toBe(
      "2026-12-05T10-20-30-456Z",
    );
  });
});

describe("supersede keeps the archive for one cutoff and renames every other dated archive aside", () => {
  it("renames each other dated archive to a superseded name beside it", async () => {
    const { deps, files } = harness();
    directoryHolds([
      "ledger.jsonl",
      "ledger.archive-2026-11-26.jsonl.gz",
      "ledger.archive-2026-11-30.jsonl.gz",
      "ledger.archive-2026-12-01.jsonl.gz",
      "other.txt",
    ]);
    await supersede(deps, LEDGER, "2026-11-30", STAMP);
    expect(files.rename.mock.calls).toEqual([
      [
        archiveOf("2026-11-26"),
        `${archiveOf("2026-11-26")}.superseded-${STAMP}`,
      ],
      [
        archiveOf("2026-12-01"),
        `${archiveOf("2026-12-01")}.superseded-${STAMP}`,
      ],
    ]);
  });

  it("looks only in the directory the ledger is in", async () => {
    const { deps } = harness();
    directoryHolds([]);
    await supersede(deps, LEDGER, "2026-11-30", STAMP);
    expect(listing).toHaveBeenCalledWith(expect.anything(), DIR);
  });

  it("renames nothing when no other dated archive is beside the ledger", async () => {
    const { deps, files } = harness();
    directoryHolds([
      "ledger.jsonl",
      "ledger.archive-2026-11-30.jsonl.gz",
      "ledger.jsonl.next",
    ]);
    await supersede(deps, LEDGER, "2026-11-30", STAMP);
    expect(files.rename).not.toHaveBeenCalled();
  });
});

describe("replaceArchive puts a finished archive where the old one was", () => {
  it("moves the old archive aside, then the new one into its place", async () => {
    const { deps, fs, files } = harness();
    fs.exists.mockResolvedValue(true);
    await replaceArchive(
      deps,
      archiveOf("2026-11-26"),
      `${LEDGER}.next`,
      STAMP,
    );
    expect(fs.exists).toHaveBeenCalledWith(archiveOf("2026-11-26"));
    expect(files.rename.mock.calls).toEqual([
      [
        archiveOf("2026-11-26"),
        `${archiveOf("2026-11-26")}.superseded-${STAMP}`,
      ],
      [`${LEDGER}.next`, archiveOf("2026-11-26")],
    ]);
  });

  it("moves the new archive into place when there is no old one to move aside", async () => {
    const { deps, fs, files } = harness();
    fs.exists.mockResolvedValue(false);
    await replaceArchive(
      deps,
      archiveOf("2026-11-26"),
      `${LEDGER}.next`,
      STAMP,
    );
    expect(files.rename.mock.calls).toEqual([
      [`${LEDGER}.next`, archiveOf("2026-11-26")],
    ]);
  });
});

describe("settle decides what an archive or restore run does with an earlier run's leftovers", () => {
  it("waits for any commit in progress, and changes nothing, on a dry run", async () => {
    const { deps, fs, files } = harness();
    await settle(deps, LEDGER, true);
    expect(waitForCommit).toHaveBeenCalledWith(fs, deps.clock, LEDGER);
    expect(listing).not.toHaveBeenCalled();
    expect(files.rename).not.toHaveBeenCalled();
    expect(fs.remove).not.toHaveBeenCalled();
  });

  it("finishes a pending run before a real one, and does not wait for a commit", async () => {
    const { deps, fs } = harness();
    directoryHolds([]);
    await settle(deps, LEDGER, false);
    expect(waitForCommit).not.toHaveBeenCalled();
    expect(fs.remove).toHaveBeenCalledWith(`${LEDGER}.committing`);
  });
});

describe("finishPending settles a run that was interrupted, once the next run starts", () => {
  it("abandons the pending copy and the live copy, and puts a restore's archive back, when the live copy is still there", async () => {
    const { deps, fs, files } = harness();
    directoryHolds([
      "ledger.jsonl",
      "ledger.jsonl.next",
      "ledger.archive-2026-11-26.jsonl.gz.next",
      "ledger.archive-2026-11-26.jsonl.gz.restoring",
    ]);
    fs.exists.mockImplementation((path) => Promise.resolve(path === LIVE_NEXT));
    vi.mocked(latestArchive).mockResolvedValue(undefined);
    await finishPending(deps, LEDGER);
    expect(files.rename.mock.calls).toEqual([
      [
        `${archiveOf("2026-11-26")}.next`,
        `${archiveOf("2026-11-26")}.next.abandoned-${STAMP}`,
      ],
      [`${archiveOf("2026-11-26")}.restoring`, archiveOf("2026-11-26")],
      [LIVE_NEXT, `${LIVE_NEXT}.abandoned-${STAMP}`],
    ]);
    expect(fs.remove).toHaveBeenCalledWith(`${LEDGER}.committing`);
  });

  it("puts the pending archive in place and renames a finished restore's copy, when there is no live copy", async () => {
    const { deps, fs, files } = harness();
    directoryHolds([
      "ledger.archive-2026-11-26.jsonl.gz.next",
      "ledger.archive-2026-11-26.jsonl.gz.restoring",
    ]);
    fs.exists.mockResolvedValue(false);
    vi.mocked(latestArchive).mockResolvedValue(undefined);
    await finishPending(deps, LEDGER);
    expect(files.rename.mock.calls).toEqual([
      [`${archiveOf("2026-11-26")}.next`, archiveOf("2026-11-26")],
      [
        `${archiveOf("2026-11-26")}.restoring`,
        `${archiveOf("2026-11-26")}.restored-${STAMP}`,
      ],
    ]);
  });

  it("supersedes the other archives once the latest archive is settled", async () => {
    const { deps, fs, files } = harness();
    directoryHolds([
      "ledger.archive-2026-11-26.jsonl.gz",
      "ledger.archive-2026-11-30.jsonl.gz",
    ]);
    fs.exists.mockResolvedValue(false);
    vi.mocked(latestArchive).mockResolvedValue({
      path: archiveOf("2026-11-30"),
      date: "2026-11-30",
    });
    await finishPending(deps, LEDGER);
    expect(files.rename.mock.calls).toEqual([
      [
        archiveOf("2026-11-26"),
        `${archiveOf("2026-11-26")}.superseded-${STAMP}`,
      ],
    ]);
  });

  it("removes the commit marker, and renames nothing, when no run was left behind", async () => {
    const { deps, fs, files } = harness();
    directoryHolds([]);
    fs.exists.mockResolvedValue(false);
    vi.mocked(latestArchive).mockResolvedValue(undefined);
    await finishPending(deps, LEDGER);
    expect(files.rename).not.toHaveBeenCalled();
    expect(fs.remove.mock.calls).toEqual([[`${LEDGER}.committing`]]);
  });
});
