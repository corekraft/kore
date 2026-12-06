import { describe, expect, it, vi } from "vitest";
import { settle } from "./archive-settle.js";
import { latestArchive, snapshot, stableRead } from "./archive-store.js";
import { withArchiveLock } from "./append-lock.js";
import { historyText, restoreArchive } from "./ledger-archive.js";
import {
  CUTOFF,
  LEDGER,
  NEXT,
  STAMP,
  archiveOf,
  entry,
  harness,
  passThroughCollaborators,
  snapshotOf,
} from "./ledger-archive-unit-support.js";

vi.mock("../runtime/index.js", () => ({
  systemClock: { now: () => new Date(0), sleep: async () => undefined },
}));
vi.mock("./archive-format.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./archive-format.js")>()),
  archiveName: vi.fn(),
  cutoffMs: vi.fn(),
  encodeEntry: vi.fn(),
}));
vi.mock("./archive-settle.js");
vi.mock("./archive-store.js");
vi.mock("./append-lock.js");
vi.mock("./history.js");
vi.mock("./stored-line.js");

const ARCHIVE = archiveOf(CUTOFF);
const ARCHIVED = entry(0, "a0");

function archivedLedger() {
  const snap = snapshotOf(["live"], {
    archive: { path: ARCHIVE, date: CUTOFF },
    entries: [ARCHIVED],
  });
  const h = harness();
  passThroughCollaborators();
  vi.mocked(snapshot).mockResolvedValue(snap);
  h.fs.readFrom.mockResolvedValue("");
  return { h, snap };
}

describe("restoreArchive holds the archive lock and reports a dry run without writing", () => {
  it("takes the archive lock on the ledger path", async () => {
    const { h } = archivedLedger();
    await restoreArchive(h.deps, LEDGER, { dryRun: true });
    expect(withArchiveLock).toHaveBeenCalledWith(
      h.fs,
      h.deps.clock,
      LEDGER,
      expect.any(Function),
    );
  });

  it("reports what it would restore, and writes nothing, on a dry run", async () => {
    const { h, snap } = archivedLedger();
    const report = await restoreArchive(h.deps, LEDGER, { dryRun: true });
    expect(report).toEqual({
      dryRun: true,
      archive: ARCHIVE,
      restored: 1,
      ledgerBytesBefore: snap.bytes,
      ledgerBytes: Buffer.byteLength("a0\nlive\n"),
    });
    expect(settle).toHaveBeenCalledWith(h.deps, LEDGER, true);
    expect(h.fs.writeFile).not.toHaveBeenCalled();
    expect(h.files.rename).not.toHaveBeenCalled();
  });
});

describe("restoreArchive puts every archived event back and renames the archive aside", () => {
  it("writes the restored ledger, then renames the archive to a restored name", async () => {
    const { h } = archivedLedger();
    const report = await restoreArchive(h.deps, LEDGER, { dryRun: false });
    expect(report.restored).toBe(1);
    expect(h.fs.writeFile).toHaveBeenCalledWith(NEXT, "a0\nlive\n");
    expect(h.files.rename.mock.calls).toEqual([
      [ARCHIVE, `${ARCHIVE}.restoring`],
      [NEXT, LEDGER],
      [`${ARCHIVE}.restoring`, `${ARCHIVE}.restored-${STAMP}`],
    ]);
    expect(h.fs.remove).toHaveBeenCalledWith(`${LEDGER}.committing`);
  });

  it("restores nothing and writes nothing when no archive exists", async () => {
    const snap = snapshotOf(["live"]);
    const h = harness();
    passThroughCollaborators();
    vi.mocked(snapshot).mockResolvedValue(snap);
    const report = await restoreArchive(h.deps, LEDGER, { dryRun: false });
    expect(report).toEqual({
      dryRun: false,
      archive: undefined,
      restored: 0,
      ledgerBytesBefore: snap.bytes,
      ledgerBytes: Buffer.byteLength("live\n"),
    });
    expect(h.fs.writeFile).not.toHaveBeenCalled();
    expect(h.files.rename).not.toHaveBeenCalled();
  });
});

describe("historyText reads the ledger's events as one text", () => {
  it("returns the ledger's own text when no archive exists", async () => {
    const h = harness();
    passThroughCollaborators();
    vi.mocked(stableRead).mockImplementation((_fs, _clock, _path, read) =>
      read(),
    );
    vi.mocked(latestArchive).mockResolvedValue(undefined);
    h.fs.readFile.mockResolvedValue("live\n");
    expect(await historyText(h.fs, h.files, LEDGER)).toBe("live\n");
    expect(stableRead).toHaveBeenCalledWith(
      h.fs,
      expect.anything(),
      LEDGER,
      expect.any(Function),
    );
  });

  it("rebuilds the text from the archived events and the live lines when an archive exists", async () => {
    const h = harness();
    passThroughCollaborators();
    vi.mocked(stableRead).mockImplementation((_fs, _clock, _path, read) =>
      read(),
    );
    vi.mocked(latestArchive).mockResolvedValue({ path: ARCHIVE, date: CUTOFF });
    vi.mocked(snapshot).mockResolvedValue(
      snapshotOf(["live"], {
        archive: { path: ARCHIVE, date: CUTOFF },
        entries: [ARCHIVED],
      }),
    );
    expect(await historyText(h.fs, h.files, LEDGER)).toBe("a0\nlive\n");
    expect(snapshot).toHaveBeenCalledWith(h.fs, h.files, LEDGER);
  });
});
