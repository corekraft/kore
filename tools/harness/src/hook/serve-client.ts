// The client's ask of the resident hook server (#2354). The answer is the server's output, or why there is
// none: the socket is absent or stale (a server should start), or the server is unavailable (it declined,
// crashed, closed early, or was too slow): the caller then runs the bundle. The socket and timers are passed in.
import { createHash } from "node:crypto";
import {
  parseReply,
  type HookOutput,
  type HookRequest,
} from "./serve-protocol.js";

/** The socket methods the client uses; the real net.Socket satisfies them through the entry's adapter. */
export interface ClientSocket {
  setEncoding: (encoding: "utf8") => void;
  on: (event: string, handler: (...args: unknown[]) => void) => ClientSocket;
  end: (data?: string) => void;
  destroy: () => void;
}

export interface ClientNet {
  connect: (path: string) => ClientSocket;
}

export interface Timers {
  set: (callback: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

export interface AskOptions {
  net: ClientNet;
  timers: Timers;
  /** How long the server may take before the client runs the bundle itself (2 s by default in the entry). */
  timeoutMs: number;
}

/** What the ask learned: the server's output, or the reason there is none. */
export type Outcome =
  | { kind: "output"; output: HookOutput }
  | { kind: "absent" }
  | { kind: "stale" }
  | { kind: "unavailable" };

/** One socket per bundle in the socket directory, so a checkout and its bundle share one resident server. */
export function socketFor(bundle: string, dir: string): string {
  const digest = createHash("sha256").update(bundle).digest("hex").slice(0, 16);
  return `${dir.replace(/\/+$/, "")}/${digest}.sock`;
}

const UNAVAILABLE: Outcome = { kind: "unavailable" };

/** The outcome of a reply the server wrote: its output, or unavailable when the reply is not one it can use. */
function outcomeOf(text: string): Outcome {
  const reply = parseReply(text);
  if (reply === undefined || reply.kind === "decline") {
    return UNAVAILABLE;
  }
  return {
    kind: "output",
    output: { code: reply.code, stdout: reply.stdout, stderr: reply.stderr },
  };
}

/** Absent when nothing listens on the socket, stale when a dead server left it behind, otherwise unavailable. */
function failureOf(error: unknown): Outcome {
  const code = (error as { code?: unknown } | undefined)?.code;
  if (code === "ENOENT") {
    return { kind: "absent" };
  }
  if (code === "ECONNREFUSED") {
    return { kind: "stale" };
  }
  return UNAVAILABLE;
}

/**
 * Sends one request to the socket and resolves with what came back, exactly once. The timer makes a
 * slow server unavailable, and a closed connection before its reply makes a crashed one unavailable.
 */
export function askServer(
  request: HookRequest,
  socket: string,
  options: AskOptions,
): Promise<Outcome> {
  return new Promise((resolve) => {
    let text = "";
    let settled = false;
    let timer: unknown;
    const finish = (outcome: Outcome) => {
      if (!settled) {
        settled = true;
        options.timers.clear(timer);
        resolve(outcome);
      }
    };
    const connection = options.net.connect(socket);
    timer = options.timers.set(() => {
      finish(UNAVAILABLE);
      connection.destroy();
    }, options.timeoutMs);
    connection.setEncoding("utf8");
    connection.on("connect", () => {
      connection.end(JSON.stringify(request));
    });
    connection.on("data", (chunk) => {
      text += String(chunk);
    });
    connection.on("end", () => {
      finish(outcomeOf(text));
    });
    connection.on("error", (error) => {
      finish(failureOf(error));
    });
    connection.on("close", () => {
      finish(UNAVAILABLE);
    });
  });
}
