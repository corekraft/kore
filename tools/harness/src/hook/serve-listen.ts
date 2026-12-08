import type { Server, Socket } from "node:net";
import type { Answer } from "./serve-answer.js";
import type { TrustEntry } from "./socket-trust.js";

export interface ListenNet {
  createServer: (
    options: { allowHalfOpen: boolean },
    listener: (socket: Socket) => void,
  ) => Server;
}

export interface ListenOptions {
  socket: string;
  net: ListenNet;
  answer: (text: string) => Promise<Answer>;
  lstat: (path: string) => TrustEntry | undefined;
  exit: () => void;
  onRequest: () => void;
  now: () => number;
  staleMs: number;
}

export interface Listening {
  stop: () => void;
}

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
      const received = options.now();
      queue = queue
        .then(async () => {
          if (options.now() - received >= options.staleMs) {
            connection.destroy();
            return;
          }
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
