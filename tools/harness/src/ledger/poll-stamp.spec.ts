import { describe, expect, it, vi } from "vitest";
import type { Clock, FileSystem } from "../runtime/index.js";
import {
  pollStampPath,
  readPollStamp,
  readSharedPollStamp,
  writePollStamp,
} from "./poll-stamp.js";

const LEDGER = "/main/.kore/state/ledger.jsonl";
const STAMP = `${LEDGER}.polled`;
const NOW = "2026-11-29T10:05:00.000Z";

/** An in-memory file system with the reads and writes the stamp makes, and nothing else. */
function memoryFs(files: Record<string, string> = {}) {
  const store = new Map(Object.entries(files));
  const fs = {
    exists: vi.fn(async (path: string) => store.has(path)),
    readFile: vi.fn(async (path: string) => {
      const text = store.get(path);
      if (text === undefined) {
        throw new Error(`ENOENT ${path}`);
      }
      return text;
    }),
    writeFile: vi.fn(async (path: string, content: string) => {
      store.set(path, content);
    }),
  };
  return { fs: fs as unknown as FileSystem, store, spies: fs };
}

const clockAt = (iso: string): Clock => ({
  now: () => new Date(iso),
  sleep: async () => undefined,
});

describe("pollStampPath", () => {
  it("names the stamp beside the ledger it stamps", () => {
    expect(pollStampPath(LEDGER)).toBe(STAMP);
  });
});

describe("writePollStamp", () => {
  it("writes the finish time of the poll beside the ledger", async () => {
    const { fs, store } = memoryFs();

    await writePollStamp(fs, clockAt(NOW), LEDGER);

    expect(store.get(STAMP)?.trim()).toBe(NOW);
  });
});

describe("readPollStamp", () => {
  it("reads back the time a poll stamped", async () => {
    const { fs } = memoryFs({ [STAMP]: `${NOW}\n` });

    const stamp = await readPollStamp(fs, LEDGER);

    expect(stamp?.toISOString()).toBe(NOW);
  });

  it("reads no stamp when the ledger has never been polled", async () => {
    const { fs, spies } = memoryFs();

    expect(await readPollStamp(fs, LEDGER)).toBeUndefined();
    expect(spies.readFile).not.toHaveBeenCalled();
  });

  it("reads a stamp that is not a time as no stamp, so the caller polls", async () => {
    const { fs } = memoryFs({ [STAMP]: "not a time\n" });

    expect(await readPollStamp(fs, LEDGER)).toBeUndefined();
  });

  it("reads the stamp of the shared ledger under a main checkout root", async () => {
    const { fs } = memoryFs({ [STAMP]: `${NOW}\n` });

    expect((await readSharedPollStamp(fs, "/main"))?.toISOString()).toBe(NOW);
  });

  it("round-trips the stamp a write made", async () => {
    const { fs } = memoryFs();

    await writePollStamp(fs, clockAt(NOW), LEDGER);

    expect((await readPollStamp(fs, LEDGER))?.toISOString()).toBe(NOW);
  });
});
