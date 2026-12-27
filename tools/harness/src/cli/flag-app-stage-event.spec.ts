import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordStageChanged } from "../ledger/index.js";
import { fakeContext } from "./command-support.js";
import { recordStageEvent } from "./flag-app-stage-event.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../ledger/index.js", () => ({
  recordStageChanged: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));

const LEDGER = { name: "stage ledger" };
const WRITTEN = { ok: true, event: { id: "flag.stage-changed:12" } };
const REFUSED = { ok: false, field: "label", message: "The ledger is full." };
const NO_ROOT = "Cannot find the main checkout root for the shared ledger.";
const SAVED = "The flag service saved the change with change_id 12.";
const NOT_WRITTEN = "The flag.stage-changed event is not written.";
const SYNC_HINT =
  "Run `harness flag app sync-events --app <app> --flag <flag>` to write it later.";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);
  vi.mocked(recordStageChanged).mockResolvedValue(WRITTEN as never);
});

describe("recordStageEvent records the stage-changed event of the answer's change_id", () => {
  it("records the stage-changed event for change_id 12 and returns 0", async () => {
    const found = fakeContext();
    expect(await recordStageEvent(found.context, { change_id: 12 })).toBe(0);
    expect(recordStageChanged).toHaveBeenCalledTimes(1);
    expect(recordStageChanged).toHaveBeenCalledWith(LEDGER, "12");
    expect(found.err()).toBe("");
  });

  it("returns 0 on a retry with the same answer, so a retry is safe", async () => {
    const found = fakeContext();
    expect(await recordStageEvent(found.context, { change_id: 12 })).toBe(0);
    expect(await recordStageEvent(found.context, { change_id: 12 })).toBe(0);
    expect(recordStageChanged).toHaveBeenNthCalledWith(2, LEDGER, "12");
    expect(found.err()).toBe("");
  });
});

describe("recordStageEvent refuses an answer without a positive whole change_id", () => {
  it("names change_id, opens no ledger and returns 1 when the answer has no change_id", async () => {
    const found = fakeContext();
    const code = await recordStageEvent(found.context, {
      subject_ref: "sr_7f3a",
    });
    expect(code).toBe(1);
    expect(openLedger).not.toHaveBeenCalled();
    expect(recordStageChanged).not.toHaveBeenCalled();
    expect(found.err()).toContain("change_id");
  });

  it.each([["12"], [1.5], [0], [-3], [null]])(
    "returns 1 and writes nothing for change_id %s, which is not a positive whole number",
    async (value) => {
      const found = fakeContext();
      expect(await recordStageEvent(found.context, { change_id: value })).toBe(
        1,
      );
      expect(recordStageChanged).not.toHaveBeenCalled();
      expect(found.err()).toContain("change_id");
    },
  );
});

describe("recordStageEvent prints the cause and returns 1 when the event is not written", () => {
  it("says the service saved the change and the event is not written when the ledger refuses it", async () => {
    vi.mocked(recordStageChanged).mockResolvedValue(REFUSED as never);
    const found = fakeContext();
    expect(await recordStageEvent(found.context, { change_id: 12 })).toBe(1);
    expect(found.err()).toContain(SAVED);
    expect(found.err()).toContain(NOT_WRITTEN);
    expect(found.err()).toContain("The ledger is full.");
    expect(found.err()).toContain(SYNC_HINT);
  });

  it("says the service saved the change and the event is not written when no ledger opens", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: NO_ROOT } as never);
    const found = fakeContext();
    expect(await recordStageEvent(found.context, { change_id: 12 })).toBe(1);
    expect(recordStageChanged).not.toHaveBeenCalled();
    expect(found.err()).toContain(SAVED);
    expect(found.err()).toContain(NOT_WRITTEN);
    expect(found.err()).toContain(NO_ROOT);
    expect(found.err()).toContain(SYNC_HINT);
  });
});
