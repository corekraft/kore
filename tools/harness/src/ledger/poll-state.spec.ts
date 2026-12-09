import { describe, expect, it, vi } from "vitest";
import * as state from "./poll-state.js";
import { readPollCursor, writePollCursor } from "./poll-cursor.js";
import { pollIndexOf } from "./poll-index.js";

vi.mock("./poll-cursor.js");
vi.mock("./poll-index.js");

describe("the poll state seam", () => {
  it("exposes only the cursor read, the cursor write and the index lookup", () => {
    expect(Object.keys(state).sort()).toEqual([
      "pollIndexOf",
      "readPollCursor",
      "writePollCursor",
    ]);
  });

  it("hands out the cursor and index functions themselves, not copies", () => {
    expect(state.readPollCursor).toBe(readPollCursor);
    expect(state.writePollCursor).toBe(writePollCursor);
    expect(state.pollIndexOf).toBe(pollIndexOf);
  });
});
