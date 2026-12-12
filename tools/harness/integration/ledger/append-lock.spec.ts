import { describe, expect, it } from "vitest";
import { Ledger } from "../../src/ledger/index.js";
import {
  MemoryArchiveFiles,
  MemoryFileSystem,
} from "../../src/testing/index.js";
import { fakeIds, LEDGER, NOW } from "./ledger-archive-support.js";

const LOCK = `${LEDGER}.appending`;

describe("Ledger.record keeps an append that arrives while an archive commits", () => {
  it("waits for the commit to let go of the ledger, then appends the event", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set(LOCK, NOW);
    fs.files.set(LEDGER, "");
    const clock = {
      now: () => new Date(NOW),
      sleep: async () => {
        fs.files.delete(LOCK);
      },
    };
    const ledger = new Ledger(
      fs,
      clock,
      fakeIds(),
      LEDGER,
      { archives: new MemoryArchiveFiles(fs.files) },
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
