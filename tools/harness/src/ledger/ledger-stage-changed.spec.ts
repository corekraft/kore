import { describe, expect, it, vi } from "vitest";
import { withAppendLock } from "./append-lock.js";
import {
  PATH,
  NOW,
  fakeClock,
  fakeFileSystem,
  fakeIds,
  passAppendLock,
} from "./ledger-support.js";
import { Ledger } from "./ledger.js";
import { recordStageChanged } from "./ledger-stage-changed.js";
import {
  parseEvent,
  type EventInput,
  type LedgerEvent,
  type ParseResult,
} from "./schema.js";

vi.mock("../runtime/index.js", () => ({ nodeArchiveFiles: {} }));
vi.mock("./append-lock.js");
vi.mock("./schema.js");

const ROW = "row-1";
const EXISTING = { id: "flag.stage-changed:row-1" } as LedgerEvent;

function setup() {
  const fs = fakeFileSystem();
  const clock = fakeClock();
  passAppendLock();
  const ledger = new Ledger(fs, clock, fakeIds(), PATH);
  return { fs, ledger };
}

function echoingParser() {
  vi.mocked(parseEvent).mockImplementation(
    (input) => ({ ok: true, event: input as EventInput }) as ParseResult,
  );
}

describe("recordStageChanged writes", () => {
  it("the event with the change row id as its label and no other field, its id derived from the row", async () => {
    const { fs, ledger } = setup();
    echoingParser();
    vi.spyOn(ledger, "list").mockResolvedValue({ events: [], skipped: 0 });
    await recordStageChanged(ledger, ROW);
    const [path, line] = fs.appendFile.mock.calls[0] ?? [];
    expect(path).toBe(PATH);
    expect(JSON.parse(String(line))).toEqual({
      schema: 1,
      id: "flag.stage-changed:row-1",
      source: "claude",
      kind: "flag.stage-changed",
      occurredAt: NOW,
      recordedAt: NOW,
      label: ROW,
    });
  });

  it("nothing when the change row already has an event, so a retry writes it once", async () => {
    const { fs, ledger } = setup();
    echoingParser();
    vi.spyOn(ledger, "list").mockResolvedValue({
      events: [EXISTING],
      skipped: 0,
    });
    expect(await recordStageChanged(ledger, ROW)).toEqual({
      ok: true,
      event: EXISTING,
    });
    expect(fs.appendFile).not.toHaveBeenCalled();
  });

  it("the event when only other change rows have one", async () => {
    const { fs, ledger } = setup();
    echoingParser();
    vi.spyOn(ledger, "list").mockResolvedValue({
      events: [{ id: "flag.stage-changed:row-2" } as LedgerEvent],
      skipped: 0,
    });
    await recordStageChanged(ledger, ROW);
    expect(fs.appendFile).toHaveBeenCalledTimes(1);
  });

  it("the event after checking for it, both inside one append lock, so two writers cannot both add it", async () => {
    const { fs, ledger } = setup();
    echoingParser();
    const order: string[] = [];
    vi.mocked(withAppendLock).mockImplementation(
      async (_fs, _clock, _path, body) => {
        order.push("lock");
        return body();
      },
    );
    vi.spyOn(ledger, "list").mockImplementation(async () => {
      order.push("check");
      return { events: [], skipped: 0 };
    });
    await recordStageChanged(ledger, ROW);
    expect(order).toEqual(["lock", "check"]);
    expect(fs.appendFile).toHaveBeenCalledTimes(1);
  });
});

describe("recordStageChanged refuses", () => {
  it("nothing for a change row id that is not 1-100 letters, digits or . _ : / # @ -, and the refusal names the row", async () => {
    const { fs, ledger } = setup();
    const result = await recordStageChanged(ledger, "row 1");
    expect(result).toEqual({
      ok: false,
      field: "label",
      message:
        'The flag.stage-changed event for change row "row 1" is refused: a change row id is 1-100 letters, digits or . _ : / # @ -. Use the id that the flag service answers with.',
    });
    expect(fs.appendFile).not.toHaveBeenCalled();
  });
});
