import { describe, expect, it } from "vitest";
import type { SessionSource } from "./retro-scan.js";
import { readSessions } from "./retro-scan-sessions.js";

const sourceOf = (id: string, read: SessionSource["read"]): SessionSource => ({
  id,
  first: "2026-12-24T10:00:00Z",
  last: "2026-12-24T10:05:00Z",
  read,
});

describe("readSessions", () => {
  it("passes each session that can be read to add, in order, and counts its skipped lines", async () => {
    const seen: string[] = [];
    const result = await readSessions(
      [
        sourceOf("a", async () => ({ id: "a", events: [], skipped: 2 })),
        sourceOf("b", async () => ({ id: "b", events: [], skipped: 1 })),
      ],
      (id) => {
        seen.push(id);
      },
    );
    expect(seen).toEqual(["a", "b"]);
    expect(result.counted.map(({ id }) => id)).toEqual(["a", "b"]);
    expect(result.skippedLines).toBe(3);
  });

  it("leaves out a session whose transcript is unavailable, and never passes it to add", async () => {
    const seen: string[] = [];
    const result = await readSessions(
      [
        sourceOf("gone", async () => ({
          id: "gone",
          events: [],
          skipped: 4,
          unavailable: true,
        })),
      ],
      (id) => {
        seen.push(id);
      },
    );
    expect(seen).toEqual([]);
    expect(result.counted).toEqual([]);
    expect(result.skippedLines).toBe(0);
  });
});
