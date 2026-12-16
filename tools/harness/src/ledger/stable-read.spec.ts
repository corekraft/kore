import { describe, expect, it, vi } from "vitest";
import { MemoryFileSystem } from "../testing/index.js";
import { ArchiveError } from "./archive-error.js";
import { generationPath, stableRead } from "./archive-store.js";
import { fakeClock } from "./ledger-support.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

const LEDGER = "/repo/.kore/state/ledger.jsonl";

describe("stableRead returns a read only when no commit landed during it", () => {
  it("returns the value of a read that no commit overlapped", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(generationPath(LEDGER), "g1");
    const value = await stableRead(
      fs,
      fakeClock(),
      LEDGER,
      async () => "events",
    );
    expect(value).toBe("events");
  });

  it("reads again when a commit changed the generation during the read", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(generationPath(LEDGER), "g1");
    let calls = 0;
    const value = await stableRead(fs, fakeClock(), LEDGER, async () => {
      calls += 1;
      if (calls === 1) {
        fs.files.set(generationPath(LEDGER), "g2");
        return "straddled";
      }
      return "settled";
    });
    expect(value).toBe("settled");
    expect(calls).toBe(2);
  });

  it("reads again when a read that straddles a commit throws", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(generationPath(LEDGER), "g1");
    let calls = 0;
    const value = await stableRead(fs, fakeClock(), LEDGER, async () => {
      calls += 1;
      if (calls === 1) {
        fs.files.set(generationPath(LEDGER), "g2");
        throw Object.assign(new Error(`ENOENT: ${LEDGER}.archive`), {
          code: "ENOENT",
        });
      }
      return "settled";
    });
    expect(value).toBe("settled");
    expect(calls).toBe(2);
  });

  it("rethrows a read error that no commit overlapped, without a second read", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(generationPath(LEDGER), "g1");
    let calls = 0;
    await expect(
      stableRead(fs, fakeClock(), LEDGER, async () => {
        calls += 1;
        throw new Error("the disk is unreadable");
      }),
    ).rejects.toThrow("the disk is unreadable");
    expect(calls).toBe(1);
  });

  it("gives up with a message when commits keep landing during every read", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(generationPath(LEDGER), "g0");
    let counter = 0;
    await expect(
      stableRead(fs, fakeClock(), LEDGER, async () => {
        counter += 1;
        fs.files.set(generationPath(LEDGER), `g${counter}`);
        return "never";
      }),
    ).rejects.toThrow(ArchiveError);
  });
});
