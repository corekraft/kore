// The resident hook server's whole run (#2354, #2539): listen on the socket, then watch the server's lifetime,
// so it stops after an idle period with no request or once its checkout's directory is gone. An address already
// in use means another server holds the socket: this one stops quietly. Every side effect is passed in.
import type { Answer } from "./serve-answer.js";
import type { Timers } from "./serve-client.js";
import {
  CHECKOUT_CHECK_MS,
  SERVE_IDLE_MS,
  watchLifetime,
  type Lifetime,
} from "./serve-lifetime.js";
import {
  listenForHooks,
  type ListenNet,
  type ListenOptions,
  type Listening,
} from "./serve-listen.js";

export interface ServeIo {
  net: ListenNet;
  /** Answers one request's text. */
  answer: (text: string) => Promise<Answer>;
  lstat: ListenOptions["lstat"];
  exit: ListenOptions["exit"];
  /** Timers that never keep the process alive on their own: the server's socket does. */
  timers: Timers;
  /** Whether the checkout the bundle runs from still exists. */
  checkoutExists: () => boolean;
}

/** Serves hook requests on the socket until the bundle is rebuilt, the server is idle, or its checkout is gone. */
export async function serveHooks(socket: string, io: ServeIo): Promise<void> {
  let lifetime: Lifetime | undefined;
  let listening: Listening;
  try {
    listening = await listenForHooks({
      socket,
      net: io.net,
      answer: io.answer,
      lstat: io.lstat,
      exit: io.exit,
      onRequest: () => lifetime?.touch(),
    });
  } catch (error) {
    if ((error as { code?: unknown }).code !== "EADDRINUSE") {
      throw error;
    }
    return;
  }
  lifetime = watchLifetime({
    timers: io.timers,
    idleMs: SERVE_IDLE_MS,
    checkMs: CHECKOUT_CHECK_MS,
    checkoutExists: io.checkoutExists,
    stop: () => {
      listening.stop();
    },
  });
}
