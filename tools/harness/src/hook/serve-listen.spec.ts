// The server's socket layer: one request per connection, answered in arrival order, and closed on request. The net module and the connections are fakes.
import type { Server, Socket } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { listenForHooks } from "./serve-listen.js";

type Handler = (...args: unknown[]) => void;

/** A fake connection: records what was written and ended, and lets the spec emit its events. */
function fakeConnection() {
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
function fakeNet(listenError?: Error) {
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
async function settle() {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

describe("hook server socket", () => {
  it("listens on the given socket path and resolves once it is listening", async () => {
    const { net, server } = fakeNet();
    await listenForHooks({
      socket: "/tmp/kore-hook.sock",
      net,
      answer: () => Promise.resolve({ reply: "", close: false }),
    });
    expect(server.listen).toHaveBeenCalledWith(
      "/tmp/kore-hook.sock",
      expect.any(Function),
    );
  });

  it("rejects when the socket cannot be listened on, so the caller starts no second server", async () => {
    const error = Object.assign(new Error("in use"), { code: "EADDRINUSE" });
    const { net } = fakeNet(error);
    await expect(
      listenForHooks({
        socket: "/tmp/kore-hook.sock",
        net,
        answer: () => Promise.resolve({ reply: "", close: false }),
      }),
    ).rejects.toBe(error);
  });
});

describe("hook server answering", () => {
  it("keeps each connection's write side open after the client ends its request, so the reply can follow", async () => {
    const { net } = fakeNet();
    await listenForHooks({
      socket: "s",
      net,
      answer: () => Promise.resolve({ reply: "", close: false }),
    });
    expect(net.createServer).toHaveBeenCalledWith(
      { allowHalfOpen: true },
      expect.any(Function),
    );
  });

  it("answers a connection's request after it ends, writing the reply and ending the connection", async () => {
    const { net, connect } = fakeNet();
    const answer = vi.fn(() => Promise.resolve({ reply: "R1", close: false }));
    await listenForHooks({ socket: "s", net, answer });
    const connection = fakeConnection();
    connect(connection);
    connection.emit("data", "REQ");
    connection.emit("data", "UEST");
    expect(connection.end).not.toHaveBeenCalled();
    connection.emit("end");
    await settle();
    expect(answer).toHaveBeenCalledWith("REQUEST");
    expect(connection.written).toEqual(["R1"]);
  });

  it("answers requests one at a time, in arrival order", async () => {
    const { net, connect } = fakeNet();
    const finish: Array<() => void> = [];
    const answer = vi.fn(
      () =>
        new Promise<{ reply: string; close: boolean }>((resolve) => {
          finish.push(() => resolve({ reply: "done", close: false }));
        }),
    );
    await listenForHooks({ socket: "s", net, answer });
    const first = fakeConnection();
    const second = fakeConnection();
    connect(first);
    first.emit("data", "one");
    first.emit("end");
    connect(second);
    second.emit("data", "two");
    second.emit("end");
    await settle();
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenLastCalledWith("one");
    finish[0]?.();
    await settle();
    expect(answer).toHaveBeenCalledTimes(2);
    expect(answer).toHaveBeenLastCalledWith("two");
  });
});

describe("hook server closing", () => {
  it("closes the server after a reply that asks it to close", async () => {
    const { net, server, connect } = fakeNet();
    await listenForHooks({
      socket: "s",
      net,
      answer: () => Promise.resolve({ reply: "bye", close: true }),
    });
    const connection = fakeConnection();
    connect(connection);
    connection.emit("end");
    await settle();
    expect(connection.written).toEqual(["bye"]);
    expect(server.close).toHaveBeenCalledTimes(1);
  });

  it("keeps serving after a reply that does not ask to close", async () => {
    const { net, server, connect } = fakeNet();
    await listenForHooks({
      socket: "s",
      net,
      answer: () => Promise.resolve({ reply: "ok", close: false }),
    });
    const connection = fakeConnection();
    connect(connection);
    connection.emit("end");
    await settle();
    expect(server.close).not.toHaveBeenCalled();
  });

  it("destroys a connection whose answer threw, and goes on serving the next", async () => {
    const { net, connect } = fakeNet();
    const answer = vi
      .fn()
      .mockRejectedValueOnce(new Error("broke"))
      .mockResolvedValueOnce({ reply: "next", close: false });
    await listenForHooks({ socket: "s", net, answer });
    const broken = fakeConnection();
    connect(broken);
    broken.emit("end");
    await settle();
    expect(broken.destroy).toHaveBeenCalledTimes(1);
    const next = fakeConnection();
    connect(next);
    next.emit("end");
    await settle();
    expect(next.written).toEqual(["next"]);
  });

  it("destroys a connection that errors while its request arrives", async () => {
    const { net, connect } = fakeNet();
    await listenForHooks({
      socket: "s",
      net,
      answer: () => Promise.resolve({ reply: "", close: false }),
    });
    const connection = fakeConnection();
    connect(connection);
    connection.emit("error", new Error("reset"));
    expect(connection.destroy).toHaveBeenCalledTimes(1);
  });
});
