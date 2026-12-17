import { describe, expect, it, vi } from "vitest";
import { withAppendLock } from "./append-lock.js";
import { parseEvent, type EventInput, type LedgerEvent } from "./schema.js";
import { parseStoredLine } from "./stored-line.js";
import {
  PATH,
  NOW,
  fakeClock,
  fakeFileSystem,
  fakeIds,
  historyOfLiveLines,
  passAppendLock,
  passStableRead,
  withCode,
} from "./ledger-support.js";
import { Ledger, type ListFilter } from "./ledger.js";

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

const start: EventInput = {
  source: "claude",
  kind: "session.start",
  occurredAt: "2026-01-02T03:00:00.000Z",
  session: "s1",
};

function setup() {
  const fs = fakeFileSystem();
  const clock = fakeClock();
  const ids = fakeIds();
  passAppendLock();
  passStableRead();
  historyOfLiveLines();
  const ledger = new Ledger(fs, clock, ids, PATH);
  return { fs, clock, ids, ledger };
}

function acceptAsStored() {
  vi.mocked(parseStoredLine).mockImplementation(
    (line) => JSON.parse(line) as LedgerEvent,
  );
}

describe("Ledger.record", () => {
  it("appends one line: the event with schema, the clock's time and a fresh id", async () => {
    const { fs, ledger } = setup();
    vi.mocked(parseEvent).mockReturnValue({ ok: true, event: start });
    const result = await ledger.record(start);
    expect(result).toEqual({
      ok: true,
      event: { ...start, schema: 1, id: "id-1", recordedAt: NOW },
    });
    expect(fs.appendFile.mock.calls).toEqual([
      [
        PATH,
        `${JSON.stringify({ ...start, schema: 1, id: "id-1", recordedAt: NOW })}\n`,
      ],
    ]);
  });

  it("appends under the append lock for the ledger path", async () => {
    const { fs, clock, ledger } = setup();
    vi.mocked(parseEvent).mockReturnValue({ ok: true, event: start });
    await ledger.record(start);
    expect(withAppendLock).toHaveBeenCalledWith(
      fs,
      clock,
      PATH,
      expect.any(Function),
    );
  });

  it("validates the input as an input event, before anything is appended", async () => {
    const { fs, ledger } = setup();
    vi.mocked(parseEvent).mockReturnValue({ ok: true, event: start });
    await ledger.record(start);
    expect(vi.mocked(parseEvent).mock.calls).toEqual([[start, "input"]]);
    expect(fs.appendFile).toHaveBeenCalledTimes(1);
  });

  it("keeps a caller-supplied id and asks the id source for none", async () => {
    const { fs, ids, ledger } = setup();
    const given = { ...start, id: "mine" };
    vi.mocked(parseEvent).mockReturnValue({ ok: true, event: given });
    const result = await ledger.record(given);
    expect(ids.next).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, event: { id: "mine" } });
    expect(fs.appendFile.mock.calls[0]?.[1]).toContain('"id":"mine"');
  });

  it("returns the validation failure, naming the field, and appends nothing", async () => {
    const { fs, ledger } = setup();
    const failure = {
      ok: false as const,
      field: "kind",
      message: "kind must be a known kind",
    };
    vi.mocked(parseEvent).mockReturnValue(failure);
    expect(await ledger.record({ ...start, kind: "nope" })).toEqual(failure);
    expect(fs.appendFile).not.toHaveBeenCalled();
  });

  it("writes each event with its own append, never rewriting earlier lines", async () => {
    const { fs, ledger } = setup();
    vi.mocked(parseEvent).mockReturnValue({ ok: true, event: start });
    await ledger.record(start);
    await ledger.record({ ...start, kind: "session.stop" });
    expect(fs.appendFile).toHaveBeenCalledTimes(2);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

function fileOf(fs: ReturnType<typeof fakeFileSystem>, text: string) {
  fs.readLines.mockImplementation(async function* () {
    yield* text.split("\n");
  });
}

function readsFailWith(fs: ReturnType<typeof fakeFileSystem>, error: Error) {
  fs.readLines.mockImplementation(() => ({
    [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(error) }),
  }));
}

describe("Ledger.recordStageChanged", () => {
  const ROW = "row-1";
  const RECORDED = {
    ok: true as const,
    event: { id: "flag.stage-changed:row-1" } as LedgerEvent,
  };

  it("writes the event with the change row id as its label and no other field, its id derived from the row", async () => {
    const { ledger } = setup();
    vi.spyOn(ledger, "list").mockResolvedValue({ events: [], skipped: 0 });
    const record = vi.spyOn(ledger, "record").mockResolvedValue(RECORDED);
    await ledger.recordStageChanged(ROW);
    expect(record.mock.calls).toEqual([
      [
        {
          source: "claude",
          kind: "flag.stage-changed",
          occurredAt: NOW,
          id: "flag.stage-changed:row-1",
          label: ROW,
        },
      ],
    ]);
  });

  it("adds no event when the change row already has one, so a retry writes it once", async () => {
    const { ledger } = setup();
    vi.spyOn(ledger, "list").mockResolvedValue({
      events: [RECORDED.event],
      skipped: 0,
    });
    const record = vi.spyOn(ledger, "record");
    expect(await ledger.recordStageChanged(ROW)).toEqual(RECORDED);
    expect(record).not.toHaveBeenCalled();
  });

  it("still writes the event when only other change rows have one", async () => {
    const { ledger } = setup();
    vi.spyOn(ledger, "list").mockResolvedValue({
      events: [{ id: "flag.stage-changed:row-2" } as LedgerEvent],
      skipped: 0,
    });
    const record = vi.spyOn(ledger, "record").mockResolvedValue(RECORDED);
    await ledger.recordStageChanged(ROW);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it("refuses a change row id that is not 1-100 letters, digits or . _ : / # @ -, names the row, and writes nothing", async () => {
    const { ledger } = setup();
    const record = vi.spyOn(ledger, "record");
    const result = await ledger.recordStageChanged("row 1");
    expect(result).toEqual({
      ok: false,
      field: "label",
      message:
        'The flag.stage-changed event for change row "row 1" is refused: a change row id is 1-100 letters, digits or . _ : / # @ -. Use the id that the flag service answers with.',
    });
    expect(record).not.toHaveBeenCalled();
  });
});

describe("Ledger.list", () => {
  it("returns every stored event in file order, with no skipped lines", async () => {
    const { fs, ledger } = setup();
    fileOf(fs, '{"id":"e1"}\n{"id":"e2"}\n');
    acceptAsStored();
    expect(await ledger.list({})).toEqual({
      events: [{ id: "e1" }, { id: "e2" }],
      skipped: 0,
    });
    expect(fs.readLines.mock.calls).toEqual([[PATH]]);
    expect(fs.readFile).not.toHaveBeenCalledWith(PATH);
  });

  it("parses each stored line with the stored-line parser, in file order", async () => {
    const { fs, ledger } = setup();
    fileOf(fs, '{"id":"e1"}\n{"id":"e2"}\n');
    acceptAsStored();
    await ledger.list({});
    expect(vi.mocked(parseStoredLine).mock.calls).toEqual([
      ['{"id":"e1"}'],
      ['{"id":"e2"}'],
    ]);
  });

  it("returns nothing, without error, when the ledger does not exist", async () => {
    const { fs, ledger } = setup();
    readsFailWith(fs, withCode("ENOENT"));
    expect(await ledger.list({})).toEqual({ events: [], skipped: 0 });
  });

  it("rethrows a read error other than a missing file", async () => {
    const { fs, ledger } = setup();
    readsFailWith(fs, withCode("EACCES", "EACCES"));
    await expect(ledger.list({})).rejects.toThrow("EACCES");
  });

  it("counts a line the stored-line parser refuses as skipped, and keeps the rest", async () => {
    const { fs, ledger } = setup();
    fileOf(fs, 'not json\n{"id":"bad"}\n{"id":"e1"}\n');
    vi.mocked(parseStoredLine).mockImplementation((line) =>
      line === '{"id":"e1"}' ? (JSON.parse(line) as LedgerEvent) : undefined,
    );
    expect(await ledger.list({})).toEqual({
      events: [{ id: "e1" }],
      skipped: 2,
    });
  });
});

describe("Ledger.list filters", () => {
  const events = [
    {
      id: "e1",
      source: "claude",
      kind: "session.start",
      occurredAt: "2026-01-02T03:00:00.000Z",
      session: "s1",
    },
    {
      id: "e2",
      source: "herdr",
      kind: "pane.spawned",
      occurredAt: "2026-01-02T04:00:00.000Z",
      pane: "w3:p1",
      idea: "0042-loop",
    },
    {
      id: "e3",
      source: "github",
      kind: "pr.opened",
      occurredAt: "2026-01-02T05:00:00.000Z",
      idea: "0042-loop",
    },
  ];

  async function listed(filter: ListFilter) {
    const { fs, ledger } = setup();
    fileOf(fs, events.map((e) => JSON.stringify(e)).join("\n"));
    acceptAsStored();
    return (await ledger.list(filter)).events.map((e) => e.id);
  }

  it.each<[ListFilter, string[]]>([
    [{ session: "s1" }, ["e1"]],
    [{ pane: "w3:p1" }, ["e2"]],
    [{ idea: "0042-loop" }, ["e2", "e3"]],
    [{ source: "github" }, ["e3"]],
    [{ kind: "pr.opened" }, ["e3"]],
    [{ session: "nobody" }, []],
  ])("keeps only the events matching %j", async (filter, expected) => {
    expect(await listed(filter)).toEqual(expected);
  });

  it.each<[ListFilter, string[]]>([
    [{ since: "2026-01-02T04:00:00.000Z" }, ["e2", "e3"]],
    [{ until: "2026-01-02T05:00:00.000Z" }, ["e1", "e2"]],
    [
      {
        since: "2026-01-02T04:00:00.000Z",
        until: "2026-01-02T05:00:00.000Z",
      },
      ["e2"],
    ],
  ])(
    "bounds by occurredAt, since inclusive and until exclusive: %j",
    async (filter, expected) => {
      expect(await listed(filter)).toEqual(expected);
    },
  );
});
