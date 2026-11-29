// How long the resident hook server lives (#2539). One server stays per checkout that served a hook, so without
// an end, deleted worktrees would keep node processes resident until the host restarts. The server stops after
// an idle period with no request, and when its checkout's directory is gone; the next call's client starts a
// new one, so an idle stop costs one cold start. The timers are passed in, so specs drive a fake clock.
import type { Timers } from "./serve-client.js";

/** How long the server waits for a request before it stops. */
export const SERVE_IDLE_MS = 10 * 60_000;
/** How often the server checks that its checkout's directory still exists. */
export const CHECKOUT_CHECK_MS = 60_000;

/** Why the server stopped. */
export type StopReason = "idle" | "checkout-gone";

export interface LifetimeOptions {
  timers: Timers;
  /** The idle period: no request for this long stops the server. */
  idleMs: number;
  /** The gap between checks of the checkout's directory. */
  checkMs: number;
  /** Whether the checkout's directory exists; a check that throws counts as gone. */
  checkoutExists: () => boolean;
  /** Stops the server; called at most once. */
  stop: (reason: StopReason) => void;
}

export interface Lifetime {
  /** A request arrived: the idle period starts again. */
  touch: () => void;
}

function exists(options: LifetimeOptions): boolean {
  try {
    return options.checkoutExists();
  } catch {
    return false;
  }
}

/** Starts both watches: the idle period and the checkout check. Each stops the server and clears the other. */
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
