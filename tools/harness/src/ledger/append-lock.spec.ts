import { describe, expect, it } from "vitest";
import { MemoryArchiveFiles, MemoryFileSystem } from "../testing/index.js";
import { fakeClock, fakeIds } from "./ledger-support.js";
import { Ledger } from "./ledger.js";
import { withAppendLock } from "./append-lock.js";

const LEDGER = "/repo/.kore/state/ledger.jsonl";
const LOCK = `${LEDGER}.appending`;
const NOW = "2026-12-05T10:00:00.000Z";

function clockReleasing(fs: MemoryFileSystem, at = NOW) {
  return {
    now: () => new Date(at),
    sleep: async () => {
      fs.files.delete(LOCK);
    },
  };
}

describe("withAppendLock holds the ledger for one write and then releases it", () => {
  it("has the lock file while the write runs and none after", async () => {
    const fs = new MemoryFileSystem();
    const clock = fakeClock(NOW);
    let during: boolean | undefined;
    await withAppendLock(fs, clock, LEDGER, async () => {
      during = fs.files.has(LOCK);
    });
    expect(during).toBe(true);
    expect(fs.files.has(LOCK)).toBe(false);
  });

  it("waits while another write holds the lock, then runs once it is released", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LOCK, NOW);
    let ran = false;
    await withAppendLock(fs, clockReleasing(fs), LEDGER, async () => {
      ran = true;
    });
    expect(ran).toBe(true);
    expect(fs.files.has(LOCK)).toBe(false);
  });

  it("takes over a lock left behind by a write that stopped long ago", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LOCK, "2026-12-05T09:00:00.000Z");
    let ran = false;
    await withAppendLock(fs, fakeClock(NOW), LEDGER, async () => {
      ran = true;
    });
    expect(ran).toBe(true);
  });

  it("gives up with a message that says what to do when a fresh lock never clears", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LOCK, NOW);
    await expect(
      withAppendLock(fs, fakeClock(NOW), LEDGER, async () => undefined),
    ).rejects.toThrow(`held by another write at ${LOCK}`);
    expect(fs.files.get(LOCK)).toBe(NOW);
  });
});

describe("Ledger.record keeps an append that arrives while an archive commits", () => {
  it("appends the event once the archive lets go of the ledger", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LOCK, NOW);
    fs.files.set(LEDGER, "");
    const ledger = new Ledger(
      fs,
      clockReleasing(fs),
      fakeIds("kept"),
      LEDGER,
      new MemoryArchiveFiles(fs.files),
    );
    const result = await ledger.record({
      source: "claude",
      kind: "session.start",
      occurredAt: "2026-12-05T09:59:00.000Z",
      session: "s1",
    });
    if (!result.ok) {
      throw new Error(result.message);
    }
    expect(fs.files.get(LEDGER)).toBe(`${JSON.stringify(result.event)}\n`);
    expect(fs.files.has(LOCK)).toBe(false);
  });
});
