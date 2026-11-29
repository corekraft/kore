// The resident hook server's socket layer (#2354): accepts a connection per hook call, reads its request
// until the client ends it, and answers the requests one at a time, in arrival order, so a request that
// swaps the environment never overlaps another. The net module is passed in, so specs fake it.
// Stopping (#2539): closing a Node server unlinks whatever file is at its socket path, so the server closes only
// while the socket is still the file it bound (device, inode and owner); otherwise another server holds that
// path now, and this one exits without closing, leaving that socket in place.
import type { Server, Socket } from "node:net";
import type { Answer } from "./serve-answer.js";
import type { TrustEntry } from "./socket-trust.js";

/** The one net call the server makes: create a server that hands each connection to a listener. */
export interface ListenNet {
  createServer: (
    options: { allowHalfOpen: boolean },
    listener: (socket: Socket) => void,
  ) => Server;
}

export interface ListenOptions {
  /** The Unix socket path to listen on. */
  socket: string;
  net: ListenNet;
  /** Answers one request's text; a close in the answer shuts the server. */
  answer: (text: string) => Promise<Answer>;
  /** The socket path's own entry, never a link's target; undefined when the path is absent. */
  lstat: (path: string) => TrustEntry | undefined;
  /** Ends the process without closing the server, so the socket path is left as it is. */
  exit: () => void;
  /** Called as each request arrives, so the server's idle period starts again. */
  onRequest: () => void;
}

/** The listening server: stop shuts it, removing its socket only when it is still the one it bound. */
export interface Listening {
  stop: () => void;
}

/** The socket path's entry now, or undefined when it is absent or cannot be read. */
function entryOf(options: ListenOptions): TrustEntry | undefined {
  try {
    return options.lstat(options.socket);
  } catch {
    return undefined;
  }
}

const sameFile = (
  bound: TrustEntry | undefined,
  now: TrustEntry | undefined,
): boolean =>
  bound !== undefined &&
  now !== undefined &&
  now.dev === bound.dev &&
  now.ino === bound.ino &&
  now.uid === bound.uid;

/**
 * Listens on the socket and resolves once it is listening. It rejects when the socket cannot be
 * listened on (another server holds it), so the caller can stop instead of serving twice.
 */
export function listenForHooks(options: ListenOptions): Promise<Listening> {
  const { socket, net, answer } = options;
  let queue: Promise<void> = Promise.resolve();
  let bound: TrustEntry | undefined;
  let stopped = false;
  const stop = () => {
    if (stopped) {
      return;
    }
    stopped = true;
    if (sameFile(bound, entryOf(options))) {
      server.close();
    } else {
      options.exit();
    }
  };
  // The client ends its request by half-closing; the write side must stay open, or the reply lands on a closed socket.
  const server = net.createServer({ allowHalfOpen: true }, (connection) => {
    options.onRequest();
    let text = "";
    connection.setEncoding("utf8");
    connection.on("data", (chunk: string) => {
      text += chunk;
    });
    connection.on("error", () => {
      connection.destroy();
    });
    connection.on("end", () => {
      queue = queue
        .then(async () => {
          const { reply, close } = await answer(text);
          connection.end(reply);
          if (close) {
            stop();
          }
        })
        .catch(() => {
          connection.destroy();
        });
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socket, () => {
      server.off("error", reject);
      bound = entryOf(options);
      resolve({ stop });
    });
  });
}
