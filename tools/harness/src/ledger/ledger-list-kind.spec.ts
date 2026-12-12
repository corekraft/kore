import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseEvent, type LedgerEvent } from "./schema.js";
import { parseStoredLine } from "./stored-line.js";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeIds,
  historyOfLiveLines,
  passStableRead,
} from "./ledger-support.js";
import { Ledger } from "./ledger.js";

vi.mock("../runtime/index.js", () => ({ nodeArchiveFiles: {} }));
vi.mock("./archive-store.js");
vi.mock("./history.js");
vi.mock("./schema.js");
vi.mock("./stored-line.js");

beforeEach(async () => {
  const actual =
    await vi.importActual<typeof import("./stored-line.js")>(
      "./stored-line.js",
    );
  vi.mocked(parseStoredLine).mockImplementation(actual.parseStoredLine);
});

function setup() {
  const fs = fakeFileSystem();
  passStableRead();
  historyOfLiveLines();
  const ledger = new Ledger(fs, fakeClock(), fakeIds(), PATH);
  return { fs, ledger };
}

function fileOf(fs: ReturnType<typeof fakeFileSystem>, text: string) {
  fs.readLines.mockImplementation(async function* () {
    yield* text.split("\n");
  });
}

function acceptEverything() {
  vi.mocked(parseEvent).mockImplementation((value) => ({
    ok: true,
    event: value as never,
  }));
}

describe("Ledger.list with a kind", () => {
  it("parses only the lines whose text holds the kind it lists", async () => {
    const { fs, ledger } = setup();
    fileOf(
      fs,
      [
        '{"kind":"tool.start"}',
        '{"kind":"decision.made","number":1}',
        '{"kind":"tool.end"}',
        "",
      ].join("\n"),
    );
    acceptEverything();

    await ledger.list({ kind: "decision.made" });

    expect(parseStoredLine).toHaveBeenCalledTimes(1);
    expect(parseStoredLine).toHaveBeenCalledWith(
      '{"kind":"decision.made","number":1}',
    );
  });

  it("returns the same events a full parse gives, for a line that holds the kind text in a nested field", async () => {
    const { fs, ledger } = setup();
    fileOf(
      fs,
      [
        '{"kind":"tool.start","detail":{"kind":"decision.made"}}',
        '{"kind":"decision.made","number":2}',
        "",
      ].join("\n"),
    );
    acceptEverything();

    const { events } = await ledger.list({ kind: "decision.made" });

    expect(events).toEqual([
      { kind: "decision.made", number: 2 },
    ] as LedgerEvent[]);
  });

  it("counts a malformed line of the listed kind as skipped, and leaves a malformed line of another kind uncounted", async () => {
    const { fs, ledger } = setup();
    fileOf(
      fs,
      ['{"kind":"decision.made"', '{"kind":"tool.start"', ""].join("\n"),
    );
    acceptEverything();

    const { events, skipped } = await ledger.list({ kind: "decision.made" });

    expect(events).toEqual([]);
    expect(skipped).toBe(1);
  });
});
