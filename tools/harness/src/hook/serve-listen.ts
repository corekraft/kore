// The resident hook server's socket layer (#2354): accepts a connection per hook call, reads its request
// until the client ends it, and answers the requests one at a time, in arrival order, so a request that
// swaps the environment never overlaps another. The net module is passed in, so specs fake it.
import type { Server, Socket } from "node:net";
import type { Answer } from "./serve-answer.js";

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
}

/**
 * Listens on the socket and resolves once it is listening. It rejects when the socket cannot be
 * listened on (another server holds it), so the caller can stop instead of serving twice.
 */
export function listenForHooks(options: ListenOptions): Promise<void> {
  const { socket, net, answer } = options;
  let queue: Promise<void> = Promise.resolve();
  // The client ends its request by half-closing; the write side must stay open, or the reply lands on a closed socket.
  const server = net.createServer({ allowHalfOpen: true }, (connection) => {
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
            server.close();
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
      resolve();
    });
  });
}
