import { describe, expect, it, vi } from "vitest";
import type { Clock } from "../runtime/index.js";
import { settleEnded } from "./end-on-hc.js";
import type { SessionRecord, SessionRegistry } from "./registry.js";

const NAME = "idea-0042-writer";
const NOW = new Date("2026-12-01T01:00:00.000Z");
const clock: Clock = { now: () => NOW, sleep: () => Promise.resolve() };

const record: SessionRecord = {
  name: NAME,
  terminal: "t2",
  result: { outcome: "done", at: "2026-12-01T00:30:00.000Z", summary: "ok" },
} as SessionRecord;

function registryOf(stored: SessionRecord | undefined) {
  const read = vi.fn().mockResolvedValue(stored);
  const write = vi.fn().mockResolvedValue(undefined);
  return {
    read,
    write,
    registry: { read, write } as unknown as SessionRegistry,
  };
}

describe("settleEnded marks an ended pane's record closed", () => {
  it("writes closedAt at the clock's time, keeping every other field of the record", async () => {
    const { registry, write } = registryOf(record);

    await settleEnded(registry, clock, NAME);

    expect(write).toHaveBeenCalledExactlyOnceWith({
      ...record,
      closedAt: "2026-12-01T01:00:00.000Z",
    });
  });

  it("leaves a record that is already closed as it is, so its first closedAt stands", async () => {
    const closed = { ...record, closedAt: "2026-12-01T00:45:00.000Z" };
    const { registry, write } = registryOf(closed as SessionRecord);

    await settleEnded(registry, clock, NAME);

    expect(write).not.toHaveBeenCalled();
  });

  it("writes nothing for a session with no record", async () => {
    const { registry, write } = registryOf(undefined);

    await settleEnded(registry, clock, NAME);

    expect(write).not.toHaveBeenCalled();
  });
});
