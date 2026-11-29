// How long the resident hook server lives (#2539): it stops after an idle period with no request, and when its
// checkout's directory is gone. The timers are a fake clock the spec advances by hand; no real timer runs.
import { describe, expect, it, vi } from "vitest";
import {
  CHECKOUT_CHECK_MS,
  SERVE_IDLE_MS,
  watchLifetime,
} from "./serve-lifetime.js";

/** A fake clock: timers fire only when the spec advances it past their due time. */
function fakeTimers() {
  let now = 0;
  let next = 0;
  const pending = new Map<number, { due: number; callback: () => void }>();
  return {
    set: vi.fn((callback: () => void, ms: number) => {
      next += 1;
      pending.set(next, { due: now + ms, callback });
      return next;
    }),
    clear: vi.fn((handle: unknown) => {
      pending.delete(handle as number);
    }),
    advance(ms: number) {
      const until = now + ms;
      for (;;) {
        const due = [...pending.entries()]
          .filter(([, timer]) => timer.due <= until)
          .sort(([, a], [, b]) => a.due - b.due)[0];
        if (due === undefined) {
          break;
        }
        pending.delete(due[0]);
        now = due[1].due;
        due[1].callback();
      }
      now = until;
    },
    pendingCount: () => pending.size,
  };
}

function watch(checkoutExists: () => boolean = () => true) {
  const timers = fakeTimers();
  const stop = vi.fn();
  const lifetime = watchLifetime({
    timers,
    idleMs: 1000,
    checkMs: 100,
    checkoutExists,
    stop,
  });
  return { timers, stop, lifetime };
}

describe("the idle period", () => {
  it("is ten minutes, with the checkout checked every minute", () => {
    expect(SERVE_IDLE_MS).toBe(10 * 60_000);
    expect(CHECKOUT_CHECK_MS).toBe(60_000);
  });

  it("stops the server once, after the idle period passes with no request", () => {
    const { timers, stop } = watch();
    timers.advance(999);
    expect(stop).not.toHaveBeenCalled();
    timers.advance(1);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledWith("idle");
    timers.advance(5000);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("restarts the idle period on each request, so a busy server keeps serving", () => {
    const { timers, stop, lifetime } = watch();
    timers.advance(900);
    lifetime.touch();
    timers.advance(900);
    expect(stop).not.toHaveBeenCalled();
    timers.advance(100);
    expect(stop).toHaveBeenCalledWith("idle");
  });

  it("leaves no timer behind once it has stopped the server", () => {
    const { timers } = watch();
    timers.advance(1000);
    expect(timers.pendingCount()).toBe(0);
  });

  it("arms no timer for a request after it has stopped", () => {
    const { timers, stop, lifetime } = watch();
    timers.advance(1000);
    lifetime.touch();
    expect(timers.pendingCount()).toBe(0);
    timers.advance(5000);
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

describe("the checkout check", () => {
  it("keeps serving while the checkout's directory exists", () => {
    const exists = vi.fn(() => true);
    const { timers, stop, lifetime } = watch(exists);
    for (let i = 0; i < 5; i += 1) {
      timers.advance(100);
      lifetime.touch();
    }
    expect(exists).toHaveBeenCalledTimes(5);
    expect(stop).not.toHaveBeenCalled();
  });

  it("stops the server once its checkout's directory is gone, before the idle period ends", () => {
    let present = true;
    const { timers, stop } = watch(() => present);
    timers.advance(100);
    expect(stop).not.toHaveBeenCalled();
    present = false;
    timers.advance(100);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledWith("checkout-gone");
    expect(timers.pendingCount()).toBe(0);
  });

  it("stops the server when the checkout cannot be checked, as if it were gone", () => {
    const { timers, stop } = watch(() => {
      throw new Error("EACCES");
    });
    timers.advance(100);
    expect(stop).toHaveBeenCalledWith("checkout-gone");
  });
});
