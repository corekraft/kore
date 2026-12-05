import { describe, expect, it } from "vitest";
import { MemoryFileSystem } from "../testing/index.js";
import { fakeClock } from "./ledger-support.js";
import { withAppendLock, withArchiveLock } from "./append-lock.js";

const LEDGER = "/repo/.kore/state/ledger.jsonl";
const LOCK = `${LEDGER}.appending`;
const ARCHIVING = `${LEDGER}.archiving`;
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
    let during: boolean | undefined;
    await withAppendLock(fs, fakeClock(NOW), LEDGER, async () => {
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

  it("does not take over a lock whose content is not yet a time, since its holder may still be writing it", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LOCK, "");
    await expect(
      withAppendLock(fs, fakeClock(NOW), LEDGER, async () => undefined),
    ).rejects.toThrow(`held by another write at ${LOCK}`);
    expect(fs.files.get(LOCK)).toBe("");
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

describe("withArchiveLock keeps two archive or restore runs from overlapping", () => {
  it("refuses to start while another run holds the archive lock, and leaves that lock alone", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(ARCHIVING, "2026-12-05T09:55:00.000Z");
    await expect(
      withArchiveLock(fs, fakeClock(NOW), LEDGER, async () => undefined),
    ).rejects.toThrow(`held by another write at ${ARCHIVING}`);
    expect(fs.files.get(ARCHIVING)).toBe("2026-12-05T09:55:00.000Z");
  });

  it("does not take over an archive lock for a run that is still working", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(ARCHIVING, "2026-12-05T09:50:00.000Z");
    await expect(
      withArchiveLock(fs, fakeClock(NOW), LEDGER, async () => undefined),
    ).rejects.toThrow(`held by another write at ${ARCHIVING}`);
  });
});
