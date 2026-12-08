import type { Server, Socket } from "node:net";
import { vi } from "vitest";
import type { TrustEntry } from "./socket-trust.js";

type Handler = (...args: unknown[]) => void;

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

export async function settle() {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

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
    now: vi.fn(() => 0),
    staleMs: 2000,
  };
}
