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
import { CLIENT_WAIT_MS } from "./serve-protocol.js";

export interface ServeIo {
  net: ListenNet;
  answer: (text: string) => Promise<Answer>;
  lstat: ListenOptions["lstat"];
  exit: ListenOptions["exit"];
  timers: Timers;
  checkoutExists: () => boolean;
  now: () => number;
}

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
      now: io.now,
      staleMs: CLIENT_WAIT_MS,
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
