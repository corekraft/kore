import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeIds,
  historyOfLiveLines,
  passAppendLock,
  passStableRead,
} from "./ledger-support.js";
import { Ledger, type LedgerPin } from "./ledger.js";
import { parseEvent, type LedgerEvent } from "./schema.js";
import { parseStoredLine } from "./stored-line.js";

vi.mock("../runtime/index.js", () => ({ nodeArchiveFiles: {} }));
vi.mock("./archive-format.js");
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

function setup(lines: string[]) {
  const fs = fakeFileSystem();
  passStableRead();
  passAppendLock();
  historyOfLiveLines();
  const pin = {
    lines: vi.fn(async () => lines),
    keep: vi.fn(),
  };
  const ledger = new Ledger(fs, fakeClock(), fakeIds(), PATH, {
    pin: pin as unknown as LedgerPin,
  });
  return { fs, pin, ledger };
}

describe("Ledger reads its lines from a pin, and writes through it", () => {
  it("lists the lines the pin gives, without reading the ledger file", async () => {
    const { fs, ledger } = setup([
      '{"kind":"decision.made","number":1}',
      '{"kind":"tool.start"}',
    ]);

    const { events } = await ledger.list({ kind: "decision.made" });

    expect(events).toEqual([{ kind: "decision.made", number: 1 }]);
    expect(fs.readLines).not.toHaveBeenCalled();
  });

  it("keeps the line it records in the pin, so the pin's later reads include it", async () => {
    const { pin, ledger } = setup([]);

    const recorded = await ledger.record({
      kind: "decision.made",
      source: "github",
      occurredAt: "2026-01-02T03:00:00.000Z",
      number: 7,
    });

    expect(recorded.ok).toBe(true);
    expect(pin.keep).toHaveBeenCalledWith(
      JSON.stringify(recorded.ok ? recorded.event : undefined),
    );
  });
});
