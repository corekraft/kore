import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseEvent, type LedgerEvent } from "./schema.js";
import { parseStoredLine } from "./stored-line.js";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeIds,
  historyOfLiveLines,
  passAppendLock,
  passStableRead,
  withCode,
} from "./ledger-support.js";
import { Ledger, LedgerPin } from "./ledger.js";

vi.mock("../runtime/index.js", () => ({ nodeArchiveFiles: {} }));
vi.mock("./archive-store.js");
vi.mock("./append-lock.js");
vi.mock("./history.js");
vi.mock("./schema.js");
vi.mock("./stored-line.js");

beforeEach(() => {
  vi.mocked(parseEvent).mockImplementation((value) => ({
    ok: true,
    event: value as never,
  }));
  vi.mocked(parseStoredLine).mockImplementation(
    (line) => JSON.parse(line) as LedgerEvent,
  );
});

function setup() {
  const fs = fakeFileSystem();
  passStableRead();
  passAppendLock();
  historyOfLiveLines();
  const pin = new LedgerPin(fs, fakeClock(), PATH);
  const ledger = () => new Ledger(fs, fakeClock(), fakeIds(), PATH, { pin });
  return { fs, ledger };
}

function fileOf(fs: ReturnType<typeof fakeFileSystem>, text: string) {
  fs.readLines.mockImplementation(async function* () {
    yield* text.split("\n");
  });
}

describe("LedgerPin reads the ledger file once for the ledgers that share it", () => {
  it("gives every list of the shared ledgers the lines of one read", async () => {
    const { fs, ledger } = setup();
    fileOf(
      fs,
      ['{"kind":"decision.made","number":1}', '{"kind":"tool.start"}', ""].join(
        "\n",
      ),
    );

    const first = await ledger().list({ kind: "decision.made" });
    const second = await ledger().list({ kind: "tool.start" });

    expect(first.events).toEqual([{ kind: "decision.made", number: 1 }]);
    expect(second.events).toEqual([{ kind: "tool.start" }]);
    expect(fs.readLines).toHaveBeenCalledTimes(1);
  });

  it("lets a later list see an event that a shared ledger recorded, without reading the file again", async () => {
    const { fs, ledger } = setup();
    fileOf(fs, "");

    await ledger().list({ kind: "decision.made" });
    const recorded = await ledger().record({
      kind: "decision.made",
      source: "github",
      occurredAt: "2026-01-02T03:00:00.000Z",
      number: 7,
    });
    const { events } = await ledger().list({ kind: "decision.made" });

    expect(recorded.ok).toBe(true);
    expect(events).toEqual([
      expect.objectContaining({ kind: "decision.made", number: 7 }),
    ]);
    expect(fs.readLines).toHaveBeenCalledTimes(1);
  });

  it("reads an absent ledger as empty, and does not fail the list", async () => {
    const { fs, ledger } = setup();
    fs.readLines.mockImplementation(() => {
      throw withCode("ENOENT");
    });

    expect(await ledger().list({ kind: "decision.made" })).toEqual({
      events: [],
      skipped: 0,
    });
    expect(fs.readLines).toHaveBeenCalledTimes(1);
  });
});
