import { describe, expect, it, vi } from "vitest";
import { history } from "./history.js";
import { replaceArchive, settle, supersede } from "./archive-settle.js";
import { readBack, snapshot, type Snapshot } from "./archive-store.js";
import { withAppendLock, withArchiveLock } from "./append-lock.js";
import { archiveTools } from "./ledger-archive.js";
import {
  CUTOFF,
  LEDGER,
  NEXT,
  NOW,
  STAMP,
  archiveOf,
  entry,
  harness,
  historyYields,
  passThroughCollaborators,
  snapshotOf,
  storedLine,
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

const OLD_TOOL = storedLine("tool.start", "2026-11-25T01:00:00.000Z", "old");
const KEPT = storedLine("session.start", "2026-11-25T02:00:00.000Z", "kept");
const RECENT_TOOL = storedLine(
  "tool.end",
  "2026-11-27T01:00:00.000Z",
  "recent",
);
const textOf = (lines: string[]) => lines.map((line) => `${line}\n`).join("");

function arrange(snap: Snapshot) {
  const h = harness();
  passThroughCollaborators();
  vi.mocked(snapshot).mockResolvedValue(snap);
  historyYields(snap.slots);
  vi.mocked(readBack).mockImplementation(async (_files, _path, expected) => [
    ...expected,
  ]);
  return h;
}

describe("archiveTools holds the archive lock on the ledger for the whole run", () => {
  it("takes the archive lock on the ledger path", async () => {
    const h = arrange(snapshotOf([]));
    await archiveTools(h.deps, LEDGER, CUTOFF, { dryRun: true });
    expect(withArchiveLock).toHaveBeenCalledWith(
      h.fs,
      h.deps.clock,
      LEDGER,
      expect.any(Function),
    );
  });
});

describe("archiveTools reports a dry run and writes nothing", () => {
  it("reports the events it would move, and writes nothing, on a dry run", async () => {
    const snap = snapshotOf([OLD_TOOL, KEPT, RECENT_TOOL]);
    const h = arrange(snap);
    const report = await archiveTools(h.deps, LEDGER, CUTOFF, { dryRun: true });
    expect(report).toEqual({
      cutoff: CUTOFF,
      dryRun: true,
      archive: archiveOf(CUTOFF),
      moved: 1,
      movedBytes: Buffer.byteLength(OLD_TOOL) + 1,
      remaining: 2,
      ledgerBytesBefore: snap.bytes,
      ledgerBytes: Buffer.byteLength(textOf([KEPT, RECENT_TOOL])),
      archived: 1,
      archiveBytes: 99,
    });
    expect(settle).toHaveBeenCalledWith(h.deps, LEDGER, true);
    expect(h.fs.writeFile).not.toHaveBeenCalled();
    expect(h.files.gzipLines).not.toHaveBeenCalled();
    expect(replaceArchive).not.toHaveBeenCalled();
    expect(supersede).not.toHaveBeenCalled();
  });

  it("does nothing, and says so, when no event is older than the cutoff", async () => {
    const h = arrange(snapshotOf([KEPT, RECENT_TOOL]));
    const report = await archiveTools(h.deps, LEDGER, CUTOFF, {
      dryRun: false,
    });
    expect(report.moved).toBe(0);
    expect(h.fs.writeFile).not.toHaveBeenCalled();
    expect(h.files.gzipLines).not.toHaveBeenCalled();
    expect(replaceArchive).not.toHaveBeenCalled();
  });
});

describe("archiveTools writes the archive and rewrites the ledger with the events kept", () => {
  it("writes the archive, rewrites the ledger with the events kept, and supersedes the older archives", async () => {
    const h = arrange(snapshotOf([OLD_TOOL, KEPT, RECENT_TOOL]));
    const report = await archiveTools(h.deps, LEDGER, CUTOFF, {
      dryRun: false,
    });
    expect(report.moved).toBe(1);
    expect(h.fs.writeFile.mock.calls[0]).toEqual([
      NEXT,
      textOf([KEPT, RECENT_TOOL]),
    ]);
    expect(h.files.gzipLines.mock.calls[0]?.[0]).toBe(
      `${archiveOf(CUTOFF)}.next`,
    );
    expect(h.files.rename.mock.calls).toEqual([[NEXT, LEDGER]]);
    expect(replaceArchive).toHaveBeenCalledWith(
      h.deps,
      archiveOf(CUTOFF),
      `${archiveOf(CUTOFF)}.next`,
      STAMP,
    );
    expect(supersede).toHaveBeenCalledWith(h.deps, LEDGER, CUTOFF, STAMP);
  });

  it("reads the moved events back from the archive before it replaces the ledger", async () => {
    const h = arrange(snapshotOf([OLD_TOOL, KEPT]));
    await archiveTools(h.deps, LEDGER, CUTOFF, { dryRun: false });
    expect(readBack).toHaveBeenCalledWith(
      h.files,
      `${archiveOf(CUTOFF)}.next`,
      [expect.objectContaining({ g: 0, line: OLD_TOOL })],
    );
  });
});

describe("archiveTools dates the archive from the cutoff and any archive already there", () => {
  it("archives into the date of an existing archive that is not before the cutoff", async () => {
    const snap = snapshotOf([OLD_TOOL, KEPT], {
      archive: { path: archiveOf("2026-11-30"), date: "2026-11-30" },
      entries: [entry(0, "earlier")],
    });
    const h = arrange(snap);
    const report = await archiveTools(h.deps, LEDGER, CUTOFF, {
      dryRun: false,
    });
    expect(report.archive).toBe(archiveOf("2026-11-30"));
    expect(report.archived).toBe(2);
    expect(replaceArchive).toHaveBeenCalledWith(
      h.deps,
      archiveOf("2026-11-30"),
      `${archiveOf("2026-11-30")}.next`,
      STAMP,
    );
  });

  it("archives into the cutoff's date when the existing archive is older than the cutoff", async () => {
    const snap = snapshotOf([OLD_TOOL, KEPT], {
      archive: { path: archiveOf("2026-11-20"), date: "2026-11-20" },
      entries: [entry(0, "earlier")],
    });
    const h = arrange(snap);
    const report = await archiveTools(h.deps, LEDGER, CUTOFF, {
      dryRun: false,
    });
    expect(report.archive).toBe(archiveOf(CUTOFF));
    expect(supersede).toHaveBeenCalledWith(h.deps, LEDGER, CUTOFF, STAMP);
  });
});

describe("archiveTools refuses, changing nothing, when the archive would not fit the ledger", () => {
  it("refuses when two events would take the same position", async () => {
    const snap: Snapshot = {
      ...snapshotOf([OLD_TOOL]),
      entries: [entry(0, "earlier")],
      slots: [{ from: "live", position: 0, line: OLD_TOOL }],
    };
    const h = arrange(snap);
    await expect(
      archiveTools(h.deps, LEDGER, CUTOFF, { dryRun: false }),
    ).rejects.toThrow(
      "would hold two events at position 0, so nothing was changed",
    );
    expect(h.fs.writeFile).not.toHaveBeenCalled();
    expect(h.files.gzipLines).not.toHaveBeenCalled();
  });

  it("refuses when the moved events do not give the ledger's order back", async () => {
    const h = arrange(snapshotOf([OLD_TOOL, KEPT]));
    historyYields([{ from: "live", position: 0, line: "WRONG" }]);
    await expect(
      archiveTools(h.deps, LEDGER, CUTOFF, { dryRun: false }),
    ).rejects.toThrow("would not give back the ledger's events in order");
    expect(h.fs.writeFile).not.toHaveBeenCalled();
    expect(withAppendLock).not.toHaveBeenCalled();
  });

  it("refuses to replace the ledger when the archive read back does not give the events back", async () => {
    const snap = snapshotOf([OLD_TOOL, KEPT]);
    const h = arrange(snap);
    vi.mocked(history)
      .mockImplementationOnce(async function* () {
        yield* snap.slots;
      })
      .mockImplementationOnce(async function* () {
        yield { from: "live", position: 0, line: "WRONG" };
      });
    await expect(
      archiveTools(h.deps, LEDGER, CUTOFF, { dryRun: false }),
    ).rejects.toThrow("would not give back the ledger's events in order");
    expect(h.files.rename).not.toHaveBeenCalled();
    expect(replaceArchive).not.toHaveBeenCalled();
    expect(withAppendLock).not.toHaveBeenCalled();
  });
});

describe("archiveTools commits under the append lock, in order", () => {
  it("marks the ledger, moves the new ledger into place, replaces the archive, then clears the mark", async () => {
    const h = arrange(snapshotOf([OLD_TOOL, KEPT, RECENT_TOOL]));
    h.fs.readFrom.mockResolvedValue("late\n");
    await archiveTools(h.deps, LEDGER, CUTOFF, { dryRun: false });
    expect(h.fs.createFile).toHaveBeenCalledWith(`${LEDGER}.committing`, NOW);
    expect(h.fs.readFrom).toHaveBeenCalledWith(LEDGER, expect.any(Number));
    expect(h.fs.appendFile).toHaveBeenCalledWith(NEXT, "late\n");
    expect(h.fs.writeFile).toHaveBeenCalledWith(
      `${LEDGER}.generation`,
      expect.stringMatching(/^2026-12-05T10:00:00\.000Z#[a-z0-9]+$/),
    );
    expect(h.fs.remove).toHaveBeenCalledWith(`${LEDGER}.committing`);
    const at = (mock: { mock: { invocationCallOrder: number[] } }) =>
      mock.mock.invocationCallOrder[0] ?? 0;
    expect(at(h.fs.createFile)).toBeLessThan(at(h.files.rename));
    expect(at(h.files.rename)).toBeLessThan(at(vi.mocked(replaceArchive)));
    expect(at(vi.mocked(replaceArchive))).toBeLessThan(at(h.fs.remove));
    expect(at(h.fs.remove)).toBeLessThan(at(vi.mocked(supersede)));
  });
});
