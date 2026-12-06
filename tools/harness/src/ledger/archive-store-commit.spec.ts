import { describe, expect, it, vi } from "vitest";
import { waitForCommit, stableRead } from "./archive-store.js";
import { fakeClock } from "./ledger-support.js";
import { COMMITTING, LEDGER, filesHolding } from "./archive-store-support.js";

vi.mock("./archive-format.js");

describe("waitForCommit holds a read until no archive or restore commit is in progress", () => {
  it("returns at once when no commit marker is there", async () => {
    const fs = filesHolding({});
    const clock = fakeClock();
    await waitForCommit(fs, clock, LEDGER);
    expect(clock.sleep).not.toHaveBeenCalled();
  });

  it("retries every 20 ms until the marker clears, then returns", async () => {
    const fs = filesHolding({});
    fs.exists
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const clock = fakeClock();
    await waitForCommit(fs, clock, LEDGER);
    expect(clock.sleep.mock.calls).toEqual([[20], [20]]);
  });

  it("gives up after 50 attempts, naming the marker and what to run", async () => {
    const fs = filesHolding({});
    fs.exists.mockResolvedValue(true);
    const clock = fakeClock();
    await expect(waitForCommit(fs, clock, LEDGER)).rejects.toThrow(
      `(${COMMITTING} is still there); finish it with harness ledger restore`,
    );
    expect(clock.sleep).toHaveBeenCalledTimes(50);
  });
});

describe("stableRead returns a read only when no commit overlapped it", () => {
  it("returns the read's value at once when nothing moved", async () => {
    const fs = filesHolding({ [`${LEDGER}.generation`]: "g1" });
    const clock = fakeClock();
    const read = vi.fn(() => Promise.resolve("value"));
    expect(await stableRead(fs, clock, LEDGER, read)).toBe("value");
    expect(read).toHaveBeenCalledTimes(1);
    expect(clock.sleep).not.toHaveBeenCalled();
  });

  it("reads again when the generation changed during the read", async () => {
    const fs = filesHolding({});
    fs.readFile
      .mockResolvedValueOnce("g1")
      .mockResolvedValueOnce("g2")
      .mockResolvedValue("g2");
    const clock = fakeClock();
    const read = vi.fn(() => Promise.resolve("value"));
    expect(await stableRead(fs, clock, LEDGER, read)).toBe("value");
    expect(read).toHaveBeenCalledTimes(2);
    expect(clock.sleep.mock.calls).toEqual([[20]]);
  });

  it("reads again when the read failed during a commit, and returns the stable read", async () => {
    const fs = filesHolding({});
    fs.readFile
      .mockResolvedValueOnce("g1")
      .mockResolvedValueOnce("g2")
      .mockResolvedValue("g2");
    const clock = fakeClock();
    const read = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("torn read"))
      .mockResolvedValue("value");
    expect(await stableRead(fs, clock, LEDGER, read)).toBe("value");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("rethrows the read's own error when the ledger did not change during it", async () => {
    const fs = filesHolding({});
    fs.readFile.mockResolvedValue("g1");
    const read = vi.fn(() => Promise.reject(new Error("disk failed")));
    await expect(stableRead(fs, fakeClock(), LEDGER, read)).rejects.toThrow(
      "disk failed",
    );
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("waits out a commit marker that is there before the read starts", async () => {
    const fs = filesHolding({});
    fs.readFile.mockResolvedValue("g1");
    fs.exists.mockResolvedValueOnce(true).mockResolvedValue(false);
    const clock = fakeClock();
    const read = vi.fn(() => Promise.resolve("value"));
    expect(await stableRead(fs, clock, LEDGER, read)).toBe("value");
    expect(clock.sleep.mock.calls).toEqual([[20]]);
  });

  it("gives up with an archive error when every attempt overlaps a commit", async () => {
    const fs = filesHolding({});
    let generation = 0;
    fs.readFile.mockImplementation(() =>
      Promise.resolve(`g${(generation += 1)}`),
    );
    const clock = fakeClock();
    const read = vi.fn(() => Promise.resolve("value"));
    await expect(stableRead(fs, clock, LEDGER, read)).rejects.toThrow(
      "changed on every attempt to read it",
    );
    expect(clock.sleep).toHaveBeenCalledTimes(50);
  });
});
