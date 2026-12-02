import type { Timers } from "./serve-client.js";

export const SERVE_IDLE_MS = 10 * 60_000;
export const CHECKOUT_CHECK_MS = 60_000;

export type StopReason = "idle" | "checkout-gone";

export interface LifetimeOptions {
  timers: Timers;
  idleMs: number;
  checkMs: number;
  checkoutExists: () => boolean;
  stop: (reason: StopReason) => void;
}

export interface Lifetime {
  touch: () => void;
}

function exists(options: LifetimeOptions): boolean {
  try {
    return options.checkoutExists();
  } catch {
    return false;
  }
}

export function watchLifetime(options: LifetimeOptions): Lifetime {
  const { timers } = options;
  let stopped = false;
  let idle: unknown;
  let check: unknown;
  const stop = (reason: StopReason) => {
    stopped = true;
    timers.clear(idle);
    timers.clear(check);
    options.stop(reason);
  };
  const armIdle = () => {
    timers.clear(idle);
    idle = timers.set(() => {
      stop("idle");
    }, options.idleMs);
  };
  const armCheck = () => {
    check = timers.set(() => {
      if (exists(options)) {
        armCheck();
      } else {
        stop("checkout-gone");
      }
    }, options.checkMs);
  };
  armIdle();
  armCheck();
  return {
    touch: () => {
      if (!stopped) {
        armIdle();
      }
    },
  };
}
