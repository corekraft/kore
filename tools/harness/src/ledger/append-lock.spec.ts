import { describe, expect, it, vi } from "vitest";
import {
  APPEND_LOCK_STALE_MS,
  withAppendLock,
  withArchiveLock,
} from "./append-lock.js";
import { fakeClock, fakeFileSystem, withCode } from "./ledger-support.js";

const LEDGER = "/repo/.kore/state/ledger.jsonl";
const LOCK = `${LEDGER}.appending`;
const ARCHIVING = `${LEDGER}.archiving`;
const NOW = "2026-12-05T10:00:00.000Z";

function lockFiles(initial: Record<string, string> = {}) {
  const fs = fakeFileSystem();
  const files = new Map(Object.entries(initial));
  fs.createFile.mockImplementation(async (path, text) => {
    if (files.has(path)) {
      throw withCode("EEXIST", `${path} exists`);
    }
    files.set(path, text);
  });
  fs.readFile.mockImplementation(async (path) => {
    const text = files.get(path);
    if (text === undefined) {
      throw withCode("ENOENT", `${path} is missing`);
    }
    return text;
  });
  fs.remove.mockImplementation(async (path) => {
    files.delete(path);
  });
  return { fs, files };
}

function clockReleasing(files: Map<string, string>, at = NOW) {
  return {
    now: () => new Date(at),
    sleep: async () => {
      files.delete(LOCK);
    },
  };
}

describe("withAppendLock holds the ledger for one write and then releases it", () => {
  it("has the lock file while the write runs and none after", async () => {
    const { fs, files } = lockFiles();
    let during: boolean | undefined;
    await withAppendLock(fs, fakeClock(NOW), LEDGER, async () => {
      during = files.has(LOCK);
    });
    expect(during).toBe(true);
    expect(files.has(LOCK)).toBe(false);
  });

  it("waits while another write holds the lock, then runs once it is released", async () => {
    const { fs, files } = lockFiles({ [LOCK]: NOW });
    let ran = false;
    await withAppendLock(fs, clockReleasing(files), LEDGER, async () => {
      ran = true;
    });
    expect(ran).toBe(true);
    expect(files.has(LOCK)).toBe(false);
  });

  it("takes over a lock left behind by a write that stopped long ago", async () => {
    const { fs } = lockFiles({ [LOCK]: "2026-12-05T09:00:00.000Z" });
    let ran = false;
    await withAppendLock(fs, fakeClock(NOW), LEDGER, async () => {
      ran = true;
    });
    expect(ran).toBe(true);
  });

  it("does not take over a lock whose content is not yet a time, since its holder may still be writing it", async () => {
    const { fs, files } = lockFiles({ [LOCK]: "" });
    await expect(
      withAppendLock(fs, fakeClock(NOW), LEDGER, async () => undefined),
    ).rejects.toThrow(`held by another write at ${LOCK}`);
    expect(files.get(LOCK)).toBe("");
  });

  it("gives up with a message that says what to do when a fresh lock never clears", async () => {
    const { fs, files } = lockFiles({ [LOCK]: NOW });
    await expect(
      withAppendLock(fs, fakeClock(NOW), LEDGER, async () => undefined),
    ).rejects.toThrow(`held by another write at ${LOCK}`);
    expect(files.get(LOCK)).toBe(NOW);
  });
});

describe("a lock whose content holds no time is judged by the age of its file", () => {
  it("takes over an empty lock left by a writer that died before it wrote the time", async () => {
    const { fs, files } = lockFiles({ [LOCK]: "" });
    vi.mocked(fs.mtimeMs).mockResolvedValue(
      Date.parse(NOW) - APPEND_LOCK_STALE_MS - 1,
    );
    let ran = false;
    await withAppendLock(fs, fakeClock(NOW), LEDGER, async () => {
      ran = true;
    });
    expect(ran).toBe(true);
    expect(files.has(LOCK)).toBe(false);
  });

  it("waits on an empty lock that was just created, and runs once it is released", async () => {
    const { fs, files } = lockFiles({ [LOCK]: "" });
    vi.mocked(fs.mtimeMs).mockResolvedValue(Date.parse(NOW));
    const clock = {
      now: () => new Date(NOW),
      sleep: vi.fn(async () => {
        files.delete(LOCK);
      }),
    };
    let ran = false;
    await withAppendLock(fs, clock, LEDGER, async () => {
      ran = true;
    });
    expect(clock.sleep).toHaveBeenCalled();
    expect(ran).toBe(true);
  });
});

describe("withArchiveLock keeps two archive or restore runs from overlapping", () => {
  it("refuses to start while another run holds the archive lock, and leaves that lock alone", async () => {
    const { fs, files } = lockFiles({
      [ARCHIVING]: "2026-12-05T09:55:00.000Z",
    });
    await expect(
      withArchiveLock(fs, fakeClock(NOW), LEDGER, async () => undefined),
    ).rejects.toThrow(`held by another write at ${ARCHIVING}`);
    expect(files.get(ARCHIVING)).toBe("2026-12-05T09:55:00.000Z");
  });

  it("does not take over an archive lock for a run that is still working", async () => {
    const { fs } = lockFiles({ [ARCHIVING]: "2026-12-05T09:50:00.000Z" });
    await expect(
      withArchiveLock(fs, fakeClock(NOW), LEDGER, async () => undefined),
    ).rejects.toThrow(`held by another write at ${ARCHIVING}`);
  });
});
