import { describe, expect, it, vi } from "vitest";
import { withAppendLock } from "./append-lock.js";
import { fakeClock, fakeFileSystem, withCode } from "./ledger-support.js";

const LEDGER = "/repo/.kore/state/ledger.jsonl";
const LOCK = `${LEDGER}.appending`;
const TAKEOVER = `${LOCK}.takeover`;
const NOW = "2026-12-05T10:00:00.000Z";
const STALE = "2026-12-05T09:00:00.000Z";
const FRESH = NOW;

type Outcome = "held" | "free";
type TakeoverOutcome = "free" | "taken" | "broken";

function creating(lock: Outcome[], takeover: TakeoverOutcome = "free") {
  const fs = fakeFileSystem();
  let lockAttempt = 0;
  fs.createFile.mockImplementation((path) => {
    if (path === TAKEOVER) {
      if (takeover === "taken") {
        return Promise.reject(withCode("EEXIST", "takeover held"));
      }
      if (takeover === "broken") {
        return Promise.reject(withCode("EIO", "takeover disk error"));
      }
      return Promise.resolve();
    }
    if (path !== LOCK) {
      return Promise.resolve();
    }
    const outcome = lock[lockAttempt] ?? "free";
    lockAttempt += 1;
    return outcome === "held"
      ? Promise.reject(withCode("EEXIST", `${LOCK} exists`))
      : Promise.resolve();
  });
  return fs;
}

describe("withAppendLock gives up on a create error that is not the lock being held", () => {
  it("rethrows the create error and holds nothing", async () => {
    const fs = fakeFileSystem();
    fs.createFile.mockRejectedValue(withCode("EIO", "disk full"));
    const body = vi.fn(() => Promise.resolve());
    await expect(
      withAppendLock(fs, fakeClock(NOW), LEDGER, body),
    ).rejects.toThrow("disk full");
    expect(body).not.toHaveBeenCalled();
    expect(fs.remove).not.toHaveBeenCalled();
  });

  it("rethrows a read error on the held lock other than the lock being gone", async () => {
    const fs = creating(["held", "held"]);
    fs.readFile.mockRejectedValue(withCode("EACCES", "no access"));
    const body = vi.fn(() => Promise.resolve());
    await expect(
      withAppendLock(fs, fakeClock(NOW), LEDGER, body),
    ).rejects.toThrow("no access");
    expect(body).not.toHaveBeenCalled();
  });
});

describe("withAppendLock waits for a held lock to be released", () => {
  it("takes the lock at once when the holder lets it go between the attempt and the read", async () => {
    const fs = creating(["held"]);
    fs.readFile.mockRejectedValue(withCode("ENOENT", "gone"));
    const clock = fakeClock(NOW);
    const body = vi.fn(() => Promise.resolve());
    await withAppendLock(fs, clock, LEDGER, body);
    expect(body).toHaveBeenCalledTimes(1);
    expect(clock.sleep).not.toHaveBeenCalled();
  });

  it("waits one retry interval while a fresh lock is held, then takes it once it is released", async () => {
    const fs = creating(["held"]);
    fs.readFile
      .mockResolvedValueOnce(FRESH)
      .mockRejectedValue(withCode("ENOENT"));
    const clock = fakeClock(NOW);
    const body = vi.fn(() => Promise.resolve());
    await withAppendLock(fs, clock, LEDGER, body);
    expect(clock.sleep.mock.calls).toEqual([[10]]);
    expect(body).toHaveBeenCalledTimes(1);
  });
});

describe("withAppendLock takes over a stale lock through the takeover file", () => {
  it("takes the stale lock over, removing the lock, the takeover file, then its own lock", async () => {
    const fs = creating(["held"]);
    fs.readFile.mockResolvedValue(STALE);
    const body = vi.fn(() => Promise.resolve());
    await withAppendLock(fs, fakeClock(NOW), LEDGER, body);
    expect(body).toHaveBeenCalledTimes(1);
    expect(fs.remove.mock.calls).toEqual([[LOCK], [TAKEOVER], [LOCK]]);
  });

  it("does not remove the lock when another writer has replaced it while the takeover ran", async () => {
    const fs = creating(["held"]);
    fs.readFile.mockResolvedValueOnce(STALE).mockResolvedValue(FRESH);
    const body = vi.fn(() => Promise.resolve());
    await withAppendLock(fs, fakeClock(NOW), LEDGER, body);
    expect(fs.remove.mock.calls).toEqual([[TAKEOVER], [LOCK]]);
  });

  it("leaves a takeover that another writer is still making, and removes it only once it is stale", async () => {
    const fs = creating(["held"], "taken");
    fs.readFile.mockResolvedValue(STALE);
    const body = vi.fn(() => Promise.resolve());
    await withAppendLock(fs, fakeClock(NOW), LEDGER, body);
    expect(fs.remove.mock.calls).toEqual([[TAKEOVER], [LOCK]]);
    expect(body).toHaveBeenCalledTimes(1);
  });

  it("does not remove a takeover file that another writer has just made", async () => {
    const fs = creating(["held"], "taken");
    fs.readFile.mockImplementation((path) =>
      Promise.resolve(path === TAKEOVER ? FRESH : STALE),
    );
    const body = vi.fn(() => Promise.resolve());
    await withAppendLock(fs, fakeClock(NOW), LEDGER, body);
    expect(fs.remove.mock.calls).toEqual([[LOCK]]);
    expect(body).toHaveBeenCalledTimes(1);
  });

  it("rethrows a takeover error other than the takeover file already being there", async () => {
    const fs = creating(["held"], "broken");
    fs.readFile.mockResolvedValue(STALE);
    const body = vi.fn(() => Promise.resolve());
    await expect(
      withAppendLock(fs, fakeClock(NOW), LEDGER, body),
    ).rejects.toThrow("takeover disk error");
    expect(body).not.toHaveBeenCalled();
    expect(fs.remove).not.toHaveBeenCalled();
  });
});

describe("withAppendLock releases its lock whatever the work does", () => {
  it("removes the lock it holds when the work inside fails, and passes the failure on", async () => {
    const fs = fakeFileSystem();
    const body = vi.fn(() => Promise.reject(new Error("work failed")));
    await expect(
      withAppendLock(fs, fakeClock(NOW), LEDGER, body),
    ).rejects.toThrow("work failed");
    expect(fs.remove).toHaveBeenCalledWith(LOCK);
  });
});
