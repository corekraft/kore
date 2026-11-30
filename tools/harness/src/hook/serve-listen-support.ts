// Fakes for the hook server's socket layer spec: the net module, its connections, and the socket file's entries.
import type { Server, Socket } from "node:net";
import { vi } from "vitest";
import type { TrustEntry } from "./socket-trust.js";

type Handler = (...args: unknown[]) => void;

/** A fake connection: records what was written and ended, and lets the spec emit its events. */
export function fakeConnection() {
  const handlers = new Map<string, Handler>();
  const connection = {
    written: [] as string[],
    ended: false,
    setEncoding: vi.fn(),
    on: vi.fn((event: string, handler: Handler) => {
      handlers.set(event, handler);
      return connection;
    }),
    end: vi.fn((body: string) => {
      connection.written.push(body);
      connection.ended = true;
    }),
    destroy: vi.fn(),
    emit: (event: string, ...args: unknown[]) => handlers.get(event)?.(...args),
  };
  return connection;
}

/** A fake net module: captures the connection listener and stands in for listen and close. */
export function fakeNet(listenError?: Error) {
  const errors: Handler[] = [];
  let listener: ((socket: Socket) => void) | undefined;
  const server = {
    once: vi.fn((event: string, handler: Handler) => {
      if (event === "error") {
        errors.push(handler);
      }
      return server;
    }),
    off: vi.fn(),
    listen: vi.fn((_path: string, done: () => void) => {
      if (listenError === undefined) {
        done();
      } else {
        errors.forEach((handler) => handler(listenError));
      }
    }),
    close: vi.fn(),
  };
  const net = {
    createServer: vi.fn(
      (_options: unknown, handler: (socket: Socket) => void) => {
        listener = handler;
        return server as unknown as Server;
      },
    ),
  };
  return {
    net,
    server,
    connect: (connection: ReturnType<typeof fakeConnection>) =>
      listener?.(connection as unknown as Socket),
  };
}

/** Lets queued promise callbacks run: the listener answers after a microtask chain, never a real timer. */
export async function settle() {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

/** A socket file's entry: its device, inode and owner name one file. */
export function entry(ino: number, uid = 1000): TrustEntry {
  return {
    uid,
    mode: 0o140755,
    dev: 7,
    ino,
    isDirectory: () => false,
    isSocket: () => true,
  };
}

/**
 * The socket's own file and the process exit: lstat answers from the list in turn (the last answer repeats), so
 * the first call is the socket as bound and later ones are the socket at stop time.
 */
export function owned(...answers: Array<TrustEntry | undefined | Error>) {
  const queue = answers.length === 0 ? [entry(42)] : answers;
  let call = 0;
  return {
    lstat: vi.fn((): TrustEntry | undefined => {
      const answer = queue[Math.min(call, queue.length - 1)];
      call += 1;
      if (answer instanceof Error) {
        throw answer;
      }
      return answer;
    }),
    exit: vi.fn(),
    onRequest: vi.fn(),
  };
}
