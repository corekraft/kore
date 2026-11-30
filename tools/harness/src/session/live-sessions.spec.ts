import { describe, expect, it, vi } from "vitest";
import type { Terminal, Terminals } from "../terminal/index.js";
import { liveSessionCount } from "./live-sessions.js";

// hc is injected through the Terminals port, so this unit starts no process.

const agent = (id: string, state: Terminal["state"] = "live"): Terminal => ({
  id,
  state,
  status: "working",
  labels: {},
  cwd: "/w",
});

const shell = (id: string): Terminal => ({
  id,
  state: "live",
  labels: {},
  cwd: "/w",
});

function listing(
  result: Terminal[] | { error: { kind: "unavailable"; message: string } },
) {
  return { list: vi.fn<Terminals["list"]>().mockResolvedValue(result) };
}

describe("session count on hc", () => {
  it("counts the live agent terminals, not finished ones or plain shells", async () => {
    const terminals = listing([
      agent("t1"),
      agent("t2"),
      agent("t3", "finished"),
      shell("t4"),
    ]);

    expect(await liveSessionCount(terminals)).toBe(2);
  });

  it("asks hc for every terminal, with no filter", async () => {
    const terminals = listing([]);

    await liveSessionCount(terminals);

    expect(terminals.list).toHaveBeenCalledExactlyOnceWith();
  });

  it("counts an empty listing as zero", async () => {
    expect(await liveSessionCount(listing([]))).toBe(0);
  });

  it("reads a listing hc cannot give as hc's own error message, never as zero", async () => {
    const terminals = listing({
      error: { kind: "unavailable", message: "hc is not running" },
    });

    expect(await liveSessionCount(terminals)).toEqual({
      error: "hc is not running",
    });
  });
});
