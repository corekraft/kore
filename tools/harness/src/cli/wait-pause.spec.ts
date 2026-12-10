import { describe, expect, it, vi } from "vitest";
import { CHECKS_POLL_MS } from "./pr-checks.js";
import { pollPause } from "./wait-pause.js";

const T0 = Date.parse("2026-01-02T03:04:05.000Z");

function clockAt() {
  let elapsed = 0;
  const sleep = vi.fn((ms: number) => {
    elapsed += ms;
    return Promise.resolve();
  });
  const clock = { now: () => new Date(T0 + elapsed), sleep };
  return { clock, sleep };
}

describe("pollPause: the default pause sleeps one poll interval, and passes the bound when less than one remains", () => {
  it("sleeps one poll interval and keeps polling while the bound has more than one left", async () => {
    const { clock, sleep } = clockAt();

    expect(await pollPause(clock)(CHECKS_POLL_MS + 1)).toBe(false);
    expect(sleep).toHaveBeenCalledExactlyOnceWith(CHECKS_POLL_MS);
  });

  it("passes the bound without sleeping when less than one poll interval remains", async () => {
    const { clock, sleep } = clockAt();

    expect(await pollPause(clock)(CHECKS_POLL_MS - 1)).toBe(true);
    expect(sleep).not.toHaveBeenCalled();
  });
});
