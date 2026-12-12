import { describe, expect, it, vi } from "vitest";
import { ArchiveError } from "./archive-error.js";
import { cutoffMs, type ArchiveEntry } from "./archive-format.js";
import { decodeArchiveLine, latestArchive } from "./archive-store.js";
import { history, type Slot } from "./history.js";
import { Ledger } from "./ledger.js";
import { parseStoredLine } from "./stored-line.js";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeIds,
  passStableRead,
} from "./ledger-support.js";

vi.mock("../runtime/index.js", () => ({ nodeArchiveFiles: {} }));
vi.mock("./append-lock.js");
vi.mock("./archive-format.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./archive-format.js")>()),
  cutoffMs: vi.fn(),
}));
vi.mock("./archive-store.js");
vi.mock("./history.js");
vi.mock("./schema.js");
vi.mock("./stored-line.js");

const ARCHIVE = "/repo/.kore/state/ledger.archive-2026-11-26.jsonl.gz";
const ARCHIVE_DATE = "2026-11-26";

interface StoredEvent {
  id: string;
  source: string;
  kind: string;
  occurredAt: string;
  session?: string;
}

const stored = (
  id: string,
  kind: string,
  occurredAt: string,
  session = "s1",
): StoredEvent => ({ id, source: "claude", kind, occurredAt, session });

const archived = (g: number, event: StoredEvent) =>
  ({
    g,
    kind: event.kind,
    occurredAt: event.occurredAt,
    line: JSON.stringify(event),
  }) as ArchiveEntry;

const TOOL_START = stored("a1", "tool.start", "2026-11-20T01:00:00.000Z");
const LIVE_END = stored("l1", "tool.end", "2026-11-27T01:00:00.000Z");
const LIVE_SESSION = stored("l2", "session.start", "2026-11-27T02:00:00.000Z");

async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of items) {
    out.push(item);
  }
  return out;
}

function ledgerWith(liveLines: string[], archiveLines: string[] = []) {
  const fs = fakeFileSystem();
  fs.readLines.mockImplementation(async function* () {
    yield* liveLines;
  });
  const archives = {
    gunzipLines: vi.fn(async function* () {
      yield* archiveLines;
    }),
    gzipLines: vi.fn(),
    gzipBytes: vi.fn(),
    rename: vi.fn(),
  };
  const ledger = new Ledger(fs, fakeClock(), fakeIds(), PATH, { archives });
  passStableRead();
  vi.mocked(parseStoredLine).mockImplementation((line) => JSON.parse(line));
  return { ledger, archives };
}

function historyOf(slots: Slot<ArchiveEntry>[]) {
  vi.mocked(history).mockImplementation(async function* (archive, live) {
    await collect(archive);
    await collect(live);
    yield* slots;
  });
}

function archiveHolds(...events: StoredEvent[]) {
  vi.mocked(latestArchive).mockResolvedValue({
    path: ARCHIVE,
    date: ARCHIVE_DATE,
  });
  vi.mocked(decodeArchiveLine).mockImplementation(
    (_path, text) => JSON.parse(text) as ArchiveEntry,
  );
  return events.map((event, g) => archived(g, event));
}

describe("Ledger.list reads the archived events the filter can match, beside the live ones", () => {
  it("lists archived and live events together, in ledger order, and reads the archive it was given", async () => {
    archiveHolds(TOOL_START);
    const entry = archived(0, TOOL_START);
    const { ledger, archives } = ledgerWith(
      [JSON.stringify(LIVE_END)],
      [JSON.stringify(entry)],
    );
    historyOf([
      { from: "archive", position: 0, item: entry },
      { from: "live", position: 1, line: JSON.stringify(LIVE_END) },
    ]);
    expect(await ledger.list({})).toEqual({
      events: [TOOL_START, LIVE_END],
      skipped: 0,
    });
    expect(archives.gunzipLines).toHaveBeenCalledWith(ARCHIVE);
  });

  it("reads no archive for a kind the archive does not hold", async () => {
    archiveHolds(TOOL_START);
    const { ledger, archives } = ledgerWith([JSON.stringify(LIVE_SESSION)]);
    historyOf([
      { from: "live", position: 0, line: JSON.stringify(LIVE_SESSION) },
    ]);
    expect(await ledger.list({ kind: "session.start" })).toEqual({
      events: [LIVE_SESSION],
      skipped: 0,
    });
    expect(latestArchive).not.toHaveBeenCalled();
    expect(archives.gunzipLines).not.toHaveBeenCalled();
  });

  it("reads no archive for a read that starts after the archive's cutoff day", async () => {
    archiveHolds(TOOL_START);
    vi.mocked(cutoffMs).mockReturnValue(Date.parse("2026-11-26T00:00:00.000Z"));
    const { ledger, archives } = ledgerWith([JSON.stringify(LIVE_END)]);
    historyOf([{ from: "live", position: 0, line: JSON.stringify(LIVE_END) }]);
    expect(await ledger.list({ since: "2026-11-27T00:00:00.000Z" })).toEqual({
      events: [LIVE_END],
      skipped: 0,
    });
    expect(archives.gunzipLines).not.toHaveBeenCalled();
  });

  it("reads no archive, and lists only the live events, when no archive exists", async () => {
    vi.mocked(latestArchive).mockResolvedValue(undefined);
    const { ledger, archives } = ledgerWith([JSON.stringify(LIVE_END)]);
    historyOf([{ from: "live", position: 0, line: JSON.stringify(LIVE_END) }]);
    expect(await ledger.list({})).toEqual({ events: [LIVE_END], skipped: 0 });
    expect(archives.gunzipLines).not.toHaveBeenCalled();
  });
});

describe("Ledger.list and listOfKind filter archived events as they filter live ones", () => {
  it("skips an archived event that the filter's kind excludes, and keeps the live event it matches", async () => {
    archiveHolds(TOOL_START);
    const entry = archived(0, TOOL_START);
    const { ledger } = ledgerWith(
      [JSON.stringify(LIVE_END)],
      [JSON.stringify(entry)],
    );
    historyOf([
      { from: "archive", position: 0, item: entry },
      { from: "live", position: 1, line: JSON.stringify(LIVE_END) },
    ]);
    expect(await ledger.list({ kind: "tool.end" })).toEqual({
      events: [LIVE_END],
      skipped: 0,
    });
  });

  it("lists an archived kind through listOfKind exactly as list does", async () => {
    archiveHolds(TOOL_START);
    const entry = archived(0, TOOL_START);
    const { ledger } = ledgerWith(
      [JSON.stringify(LIVE_END)],
      [JSON.stringify(entry)],
    );
    historyOf([
      { from: "archive", position: 0, item: entry },
      { from: "live", position: 1, line: JSON.stringify(LIVE_END) },
    ]);
    const listed = await ledger.list({ session: "s1", kind: "tool.start" });
    expect(await ledger.listOfKind("tool.start", { session: "s1" })).toEqual(
      listed.events,
    );
  });
});

describe("Ledger.list reports a damaged archive by naming the archive", () => {
  it("adds the archive's path to an archive error raised while its events are read", async () => {
    archiveHolds(TOOL_START);
    vi.mocked(decodeArchiveLine).mockImplementation(() => {
      throw new ArchiveError("a line is damaged");
    });
    const { ledger } = ledgerWith([], [JSON.stringify(TOOL_START)]);
    historyOf([]);
    await expect(ledger.list({})).rejects.toThrow(
      `${ARCHIVE}: a line is damaged`,
    );
  });

  it("does not repeat the archive's path in an error that already names it", async () => {
    archiveHolds(TOOL_START);
    vi.mocked(decodeArchiveLine).mockImplementation(() => {
      throw new ArchiveError(`${ARCHIVE} is damaged`);
    });
    const { ledger } = ledgerWith([], [JSON.stringify(TOOL_START)]);
    historyOf([]);
    const error = await ledger.list({}).catch((caught: unknown) => caught);
    expect((error as Error).message).toBe(`${ARCHIVE} is damaged`);
  });

  it("rethrows an error that is not an archive error unchanged", async () => {
    archiveHolds(TOOL_START);
    vi.mocked(decodeArchiveLine).mockImplementation(() => {
      throw new Error("disk gone");
    });
    const { ledger } = ledgerWith([], [JSON.stringify(TOOL_START)]);
    historyOf([]);
    const error = await ledger.list({}).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ArchiveError);
    expect((error as Error).message).toBe("disk gone");
  });
});

it("parses archived lines with the stored-line reader the live lines use", async () => {
  archiveHolds(TOOL_START);
  const entry = archived(0, TOOL_START);
  const { ledger } = ledgerWith([], [JSON.stringify(entry)]);
  historyOf([{ from: "archive", position: 0, item: entry }]);
  await ledger.list({});
  expect(parseStoredLine).toHaveBeenCalledWith(JSON.stringify(TOOL_START));
});
