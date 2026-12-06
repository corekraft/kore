import { describe, expect, it, vi } from "vitest";
import { decodeEntry, type ArchiveEntry } from "./archive-format.js";
import {
  asAsync,
  committingPath,
  decodeArchiveLine,
  generationOf,
  generationPath,
  historyLines,
  latestArchive,
  linesOf,
  listing,
  readArchive,
  readLedgerText,
} from "./archive-store.js";
import { withCode, fakeFileSystem } from "./ledger-support.js";
import {
  LEDGER,
  archiveFiles,
  archiveOf,
  collect,
  directoryHolds,
  entry,
  filesHolding,
} from "./archive-store-support.js";

vi.mock("./archive-format.js");

const DIR = "/repo/.kore/state";

describe("asAsync and linesOf give a list as an async stream and split text into lines", () => {
  it("yields each item in order", async () => {
    expect(await collect(asAsync(["a", "b", "c"]))).toEqual(["a", "b", "c"]);
  });

  it("splits text on newlines and drops the empty lines", () => {
    expect(linesOf("a\n\nb\n")).toEqual(["a", "b"]);
    expect(linesOf("")).toEqual([]);
  });
});

describe("listing reads a directory's names, and an absent directory has none", () => {
  it("returns the names the directory holds", async () => {
    const fs = filesHolding({});
    fs.readdir.mockResolvedValue(["ledger.jsonl", "other.txt"]);
    expect(await listing(fs, DIR)).toEqual(["ledger.jsonl", "other.txt"]);
    expect(fs.readdir).toHaveBeenCalledWith(DIR);
  });

  it("returns no names when the directory does not exist", async () => {
    const fs = filesHolding({});
    fs.readdir.mockRejectedValue(withCode("ENOENT"));
    expect(await listing(fs, DIR)).toEqual([]);
  });

  it("rethrows any other read error", async () => {
    const fs = filesHolding({});
    fs.readdir.mockRejectedValue(withCode("EACCES", "no access"));
    await expect(listing(fs, DIR)).rejects.toThrow("no access");
  });
});

describe("latestArchive finds the newest dated archive beside the ledger", () => {
  it("returns the archive with the latest date, with its path", async () => {
    const fs = filesHolding({});
    fs.readdir.mockResolvedValue(
      directoryHolds([
        "ledger.jsonl",
        "ledger.archive-2026-12-01.jsonl.gz",
        "ledger.archive-2026-11-26.jsonl.gz",
      ]),
    );
    expect(await latestArchive(fs, LEDGER)).toEqual({
      path: archiveOf("2026-12-01"),
      date: "2026-12-01",
    });
  });

  it("returns nothing when no dated archive is beside the ledger", async () => {
    const fs = filesHolding({});
    fs.readdir.mockResolvedValue(directoryHolds(["ledger.jsonl"]));
    expect(await latestArchive(fs, LEDGER)).toBeUndefined();
  });
});

describe("decodeArchiveLine and readArchive refuse a line that is not an archived event", () => {
  it("returns the entry the line decodes to", () => {
    const decoded: ArchiveEntry = entry(3, "{}");
    vi.mocked(decodeEntry).mockReturnValue(decoded);
    expect(decodeArchiveLine("/archive", "3\ttool.start\tx\t{}")).toBe(decoded);
  });

  it("throws an archive error that names the archive when the line does not decode", () => {
    vi.mocked(decodeEntry).mockReturnValue(undefined);
    expect(() => decodeArchiveLine("/archive", "damaged")).toThrow(
      "archive /archive holds a line that is not an archived event, so it is damaged; do not edit it by hand",
    );
  });

  it("reads every line of an archive through the decoder, in order", async () => {
    vi.mocked(decodeEntry)
      .mockReturnValueOnce(entry(0, "first"))
      .mockReturnValueOnce(entry(1, "second"));
    const files = archiveFiles(["0\tfirst", "1\tsecond"]);
    expect(await readArchive(files, "/archive")).toEqual([
      entry(0, "first"),
      entry(1, "second"),
    ]);
    expect(vi.mocked(decodeEntry).mock.calls).toEqual([
      ["0\tfirst"],
      ["1\tsecond"],
    ]);
  });

  it("fails the whole read when one line of an archive does not decode", async () => {
    vi.mocked(decodeEntry).mockReturnValue(undefined);
    const files = archiveFiles(["damaged"]);
    await expect(readArchive(files, "/archive")).rejects.toThrow(
      "holds a line that is not an archived event",
    );
  });
});

describe("the commit marker and generation file name the ledger's companions", () => {
  it("names the commit marker and the generation file beside the ledger", () => {
    expect(committingPath(LEDGER)).toBe(`${LEDGER}.committing`);
    expect(generationPath(LEDGER)).toBe(`${LEDGER}.generation`);
  });
});

describe("readLedgerText and generationOf read a file that may not exist yet", () => {
  it("returns the ledger's text", async () => {
    const fs = filesHolding({ [LEDGER]: "a\n" });
    expect(await readLedgerText(fs, LEDGER)).toBe("a\n");
  });

  it("returns no text when the ledger does not exist", async () => {
    const fs = filesHolding({});
    expect(await readLedgerText(fs, LEDGER)).toBe("");
  });

  it("rethrows any other error reading the ledger", async () => {
    const fs = fakeFileSystem();
    fs.readFile.mockRejectedValue(withCode("EIO", "disk failed"));
    await expect(readLedgerText(fs, LEDGER)).rejects.toThrow("disk failed");
  });

  it("returns the generation token the ledger's generation file holds", async () => {
    const fs = filesHolding({ [`${LEDGER}.generation`]: "token-1" });
    expect(await generationOf(fs, LEDGER)).toBe("token-1");
  });

  it("returns an empty generation when no generation file exists", async () => {
    const fs = filesHolding({});
    expect(await generationOf(fs, LEDGER)).toBe("");
  });

  it("rethrows any other error reading the generation file", async () => {
    const fs = fakeFileSystem();
    fs.readFile.mockRejectedValue(withCode("EIO", "disk failed"));
    await expect(generationOf(fs, LEDGER)).rejects.toThrow("disk failed");
  });
});

describe("historyLines gives each slot's line in order, archived or live", () => {
  it("returns the archived event's line and the live line, in slot order", () => {
    expect(
      historyLines([
        { from: "archive", position: 0, item: entry(0, "A") },
        { from: "live", position: 1, line: "B" },
      ]),
    ).toEqual(["A", "B"]);
  });
});
