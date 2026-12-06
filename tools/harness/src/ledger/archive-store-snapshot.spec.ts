import { describe, expect, it, vi } from "vitest";
import { decodeEntry, encodeEntry } from "./archive-format.js";
import { ArchiveError } from "./archive-error.js";
import { readBack, snapshot } from "./archive-store.js";
import { history } from "./history.js";
import { fakeFileSystem } from "./ledger-support.js";
import {
  LEDGER,
  archiveFiles,
  archiveOf,
  collect,
  directoryHolds,
  entry,
  filesHolding,
  historyYields,
} from "./archive-store-support.js";

vi.mock("./archive-format.js");
vi.mock("./history.js");

describe("readBack checks an archive written to disk against the events it was meant to hold", () => {
  it("returns the entries read back when they match the expected events", async () => {
    vi.mocked(encodeEntry).mockImplementation((e) => e.line);
    vi.mocked(decodeEntry)
      .mockReturnValueOnce(entry(0, "a"))
      .mockReturnValueOnce(entry(1, "b"));
    const files = archiveFiles(["a", "b"]);
    expect(
      await readBack(files, "/archive", [entry(0, "a"), entry(1, "b")]),
    ).toEqual([entry(0, "a"), entry(1, "b")]);
  });

  it("refuses when the archive cannot be read back from disk", async () => {
    const files = archiveFiles([]);
    files.gunzipLines.mockImplementation(async function* () {
      yield* [];
      throw new Error("bad gzip");
    });
    await expect(readBack(files, "/archive", [entry(0, "a")])).rejects.toThrow(
      "/archive could not be read back from disk (bad gzip), so nothing was changed",
    );
  });

  it("refuses when the archive holds a different number of events", async () => {
    vi.mocked(encodeEntry).mockImplementation((e) => e.line);
    vi.mocked(decodeEntry).mockReturnValueOnce(entry(0, "a"));
    const files = archiveFiles(["a"]);
    await expect(
      readBack(files, "/archive", [entry(0, "a"), entry(1, "b")]),
    ).rejects.toThrow("does not hold the events being moved");
  });

  it("refuses, with an archive error, when one event read back differs from the one expected", async () => {
    vi.mocked(encodeEntry).mockImplementation((e) => e.line);
    vi.mocked(decodeEntry).mockReturnValueOnce(entry(0, "changed"));
    const files = archiveFiles(["changed"]);
    await expect(
      readBack(files, "/archive", [entry(0, "a")]),
    ).rejects.toBeInstanceOf(ArchiveError);
  });
});

describe("snapshot reads the ledger and its archive into the slots the history places", () => {
  it("keeps only complete lines and reads the history of a ledger with no archive", async () => {
    const fs = filesHolding({ [LEDGER]: "a\nb\npartial" });
    fs.readdir.mockResolvedValue([]);
    historyYields([{ from: "live", position: 0, line: "a" }]);
    const snap = await snapshot(fs, archiveFiles([]), LEDGER);
    expect(snap).toEqual({
      bytes: 4,
      lines: ["a", "b"],
      archive: undefined,
      entries: [],
      slots: [{ from: "live", position: 0, line: "a" }],
    });
    const [archived, live] = vi.mocked(history).mock.calls[0] as [
      AsyncIterable<unknown>,
      AsyncIterable<string>,
    ];
    expect(await collect(archived)).toEqual([]);
    expect(await collect(live)).toEqual(["a", "b"]);
  });

  it("places the archive's entries at their positions among the live lines", async () => {
    const fs = filesHolding({ [LEDGER]: "live\n" });
    fs.readdir.mockResolvedValue(
      directoryHolds(["ledger.archive-2026-11-26.jsonl.gz"]),
    );
    vi.mocked(decodeEntry).mockReturnValueOnce(entry(0, "archived"));
    historyYields([]);
    const snap = await snapshot(fs, archiveFiles(["0\tarchived"]), LEDGER);
    expect(snap.archive).toEqual({
      path: archiveOf("2026-11-26"),
      date: "2026-11-26",
    });
    expect(snap.entries).toEqual([entry(0, "archived")]);
    const [archived] = vi.mocked(history).mock.calls[0] as [
      AsyncIterable<unknown>,
      unknown,
    ];
    expect(await collect(archived)).toEqual([
      { position: 0, item: entry(0, "archived") },
    ]);
  });

  it("reads the ledger's text through the file system and not the archive files", async () => {
    const fs = fakeFileSystem();
    fs.readFile.mockResolvedValue("");
    fs.readdir.mockResolvedValue([]);
    historyYields([]);
    await snapshot(fs, archiveFiles([]), LEDGER);
    expect(fs.readFile).toHaveBeenCalledWith(LEDGER);
  });
});
