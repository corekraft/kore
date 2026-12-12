import { describe, expect, it } from "vitest";
import {
  MemoryArchiveFiles,
  MemoryFileSystem,
} from "../../src/testing/index.js";
import { fakeClock, fakeIds } from "./ledger-archive-support.js";
import {
  Ledger,
  encodeEntry,
  type ListFilter,
} from "../../src/ledger/index.js";

const LEDGER = "/repo/.kore/state/ledger.jsonl";
const ARCHIVE = "/repo/.kore/state/ledger.archive-2026-11-26.jsonl.gz";

function event(id: string, kind: string, occurredAt: string, extra = {}) {
  return JSON.stringify({
    schema: 1,
    id,
    source: "claude",
    kind,
    occurredAt,
    recordedAt: occurredAt,
    session: "s1",
    ...(kind.startsWith("tool.") ? { tool: "Bash" } : {}),
    ...(kind === "tool.end" ? { outcome: "success" } : {}),
    ...extra,
  });
}

function archived(
  g: number,
  id: string,
  kind: "tool.start" | "tool.end",
  occurredAt: string,
): string {
  return encodeEntry({
    g,
    kind,
    occurredAt,
    line: event(id, kind, occurredAt),
  });
}

const A = "2026-11-01T00:00:00.000Z";
const B = "2026-11-02T00:00:00.000Z";
const C = "2026-11-03T00:00:00.000Z";
const D = "2026-11-04T00:00:00.000Z";
const E = "2026-11-30T00:00:00.000Z";

function setup(options: { archive: boolean }) {
  const fs = new MemoryFileSystem();
  const archives = new MemoryArchiveFiles(fs.files);
  const live = [
    event("a", "session.start", A),
    event("c", "session.start", C),
    event("e", "tool.start", E),
    event("f", "session.start", E),
  ];
  if (options.archive) {
    fs.files.set(LEDGER, `${live.join("\n")}\n`);
    fs.files.set(
      ARCHIVE,
      [archived(1, "b", "tool.start", B), archived(3, "d", "tool.end", D)].join(
        "\n",
      ) + "\n",
    );
  } else {
    fs.files.set(
      LEDGER,
      [
        event("a", "session.start", A),
        event("b", "tool.start", B),
        event("c", "session.start", C),
        event("d", "tool.end", D),
        event("e", "tool.start", E),
        event("f", "session.start", E),
      ].join("\n") + "\n",
    );
  }
  const ledger = new Ledger(fs, fakeClock(), fakeIds(), LEDGER, { archives });
  return { fs, archives, ledger };
}

async function ids(filter: ListFilter, archive: boolean): Promise<string[]> {
  const { ledger } = setup({ archive });
  const { events, skipped } = await ledger.list(filter);
  expect(skipped).toBe(0);
  return events.map((e) => e.id as string);
}

describe("a ledger read returns the same events in the same order with or without the archive", () => {
  it("lists every event in the order it was written, archived ones included", async () => {
    expect(await ids({}, true)).toEqual(await ids({}, false));
    expect(await ids({}, true)).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("returns the same events for a session filter that every archived event matches", async () => {
    expect(await ids({ session: "s1" }, true)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
    ]);
  });

  it("returns the archived tool starts for a tool kind, in order, with the live ones", async () => {
    expect(await ids({ kind: "tool.start" }, true)).toEqual(["b", "e"]);
  });

  it("returns the events before an until time, archived ones included", async () => {
    expect(await ids({ until: "2026-11-03T00:00:00.000Z" }, true)).toEqual([
      "a",
      "b",
    ]);
  });

  it("reads a ledger with no archive as it did before archiving existed", async () => {
    expect(await ids({}, false)).toEqual(["a", "b", "c", "d", "e", "f"]);
  });
});

describe("a read that cannot match an archived event does not open the archive", () => {
  it("leaves the archive closed for a kind that no tool event has", async () => {
    const { ledger, archives } = setup({ archive: true });
    const { events } = await ledger.list({ kind: "session.start" });
    expect(events.map((e) => e.id)).toEqual(["a", "c", "f"]);
    expect(archives.opened).toEqual([]);
  });

  it("leaves the archive closed for a time window wholly after the cutoff", async () => {
    const { ledger, archives } = setup({ archive: true });
    const { events } = await ledger.list({
      since: "2026-11-26T00:00:00.000Z",
    });
    expect(events.map((e) => e.id)).toEqual(["e", "f"]);
    expect(archives.opened).toEqual([]);
  });

  it("opens the archive for a tool kind, whatever the time", async () => {
    const { ledger, archives } = setup({ archive: true });
    await ledger.list({ kind: "tool.end" });
    expect(archives.opened).toEqual([ARCHIVE]);
  });

  it("opens the archive for a window that starts before the cutoff", async () => {
    const { ledger, archives } = setup({ archive: true });
    await ledger.list({ since: "2026-11-01T00:00:00.000Z" });
    expect(archives.opened).toEqual([ARCHIVE]);
  });

  it("opens the archive for a read with no kind or time limit", async () => {
    const { ledger, archives } = setup({ archive: true });
    await ledger.list({ session: "s1" });
    expect(archives.opened).toEqual([ARCHIVE]);
  });
});

describe("a read refuses an archive that does not fit the ledger", () => {
  it("throws rather than returning events in a wrong order", async () => {
    const { fs, archives, ledger } = setup({ archive: true });
    fs.files.set(ARCHIVE, `${archived(9, "b", "tool.start", B)}\n`);
    await expect(ledger.list({})).rejects.toThrow(
      "an archived event sits at position 9",
    );
    expect(archives.opened).toEqual([ARCHIVE]);
  });

  it("throws when an archive line is not an archived event", async () => {
    const { fs, ledger } = setup({ archive: true });
    fs.files.set(ARCHIVE, '{"g":1}\n');
    await expect(ledger.list({})).rejects.toThrow(
      `archive ${ARCHIVE} holds a line that is not an archived event`,
    );
  });
});
