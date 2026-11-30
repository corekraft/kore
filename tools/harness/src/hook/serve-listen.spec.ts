// The server's socket layer: one request per connection, answered in arrival order, and closed on request; it
// stops removing only the socket it bound (#2539). The net module, the connections and the socket file are fakes.
import { describe, expect, it, vi } from "vitest";
import { listenForHooks } from "./serve-listen.js";
import {
  entry,
  fakeConnection,
  fakeNet,
  owned,
  settle,
} from "./serve-listen-support.js";

describe("hook server socket", () => {
  it("listens on the given socket path and resolves once it is listening", async () => {
    const { net, server } = fakeNet();
    await listenForHooks({
      socket: "/tmp/kore-hook.sock",
      net,
      answer: () => Promise.resolve({ reply: "", close: false }),
      ...owned(),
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
        ...owned(),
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
      ...owned(),
    });
    expect(net.createServer).toHaveBeenCalledWith(
      { allowHalfOpen: true },
      expect.any(Function),
    );
  });

  it("answers a connection's request after it ends, writing the reply and ending the connection", async () => {
    const { net, connect } = fakeNet();
    const answer = vi.fn(() => Promise.resolve({ reply: "R1", close: false }));
    await listenForHooks({ socket: "s", net, answer, ...owned() });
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
    await listenForHooks({ socket: "s", net, answer, ...owned() });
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
      ...owned(),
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
      ...owned(),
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
    await listenForHooks({ socket: "s", net, answer, ...owned() });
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
      ...owned(),
    });
    const connection = fakeConnection();
    connect(connection);
    connection.emit("error", new Error("reset"));
    expect(connection.destroy).toHaveBeenCalledTimes(1);
  });
});

describe("hook server activity", () => {
  it("reports each request as it arrives, so the idle period starts again", async () => {
    const { net, connect } = fakeNet();
    const io = owned();
    await listenForHooks({
      socket: "s",
      net,
      answer: () => Promise.resolve({ reply: "", close: false }),
      ...io,
    });
    connect(fakeConnection());
    connect(fakeConnection());
    expect(io.onRequest).toHaveBeenCalledTimes(2);
  });
});

/** A server listening on its socket with the socket file and exit given, and its stop handle. */
async function listening(io: ReturnType<typeof owned>) {
  const fake = fakeNet();
  const handle = await listenForHooks({
    socket: "/run/kore-hook/a.sock",
    net: fake.net,
    answer: () => Promise.resolve({ reply: "", close: false }),
    ...io,
  });
  return { ...fake, handle };
}

describe("hook server stopping (#2539)", () => {
  it("records the socket it bound once it is listening", async () => {
    const io = owned();
    await listening(io);
    expect(io.lstat).toHaveBeenCalledWith("/run/kore-hook/a.sock");
  });

  it("closes the server, which removes its socket, when the socket is still the one it bound", async () => {
    const io = owned(entry(42), entry(42));
    const { server, handle } = await listening(io);
    handle.stop();
    expect(server.close).toHaveBeenCalledTimes(1);
    expect(io.exit).not.toHaveBeenCalled();
  });

  it("leaves a socket another server bound in its place, exiting without closing", async () => {
    const io = owned(entry(42), entry(43));
    const { server, handle } = await listening(io);
    handle.stop();
    expect(server.close).not.toHaveBeenCalled();
    expect(io.exit).toHaveBeenCalledTimes(1);
  });

  it("leaves a socket another user now owns at the same inode", async () => {
    const io = owned(entry(42), entry(42, 1001));
    const { server, handle } = await listening(io);
    handle.stop();
    expect(server.close).not.toHaveBeenCalled();
    expect(io.exit).toHaveBeenCalledTimes(1);
  });

  it("exits without closing when its socket is gone or cannot be read", async () => {
    for (const now of [undefined, new Error("EACCES")]) {
      const io = owned(entry(42), now);
      const { server, handle } = await listening(io);
      handle.stop();
      expect(server.close).not.toHaveBeenCalled();
      expect(io.exit).toHaveBeenCalledTimes(1);
    }
  });

  it("exits without closing when the socket could not be read as it was bound", async () => {
    const io = owned(new Error("EACCES"), entry(42));
    const { server, handle } = await listening(io);
    handle.stop();
    expect(server.close).not.toHaveBeenCalled();
    expect(io.exit).toHaveBeenCalledTimes(1);
  });

  it("stops once, however often it is asked", async () => {
    const io = owned();
    const { server, handle } = await listening(io);
    handle.stop();
    handle.stop();
    expect(server.close).toHaveBeenCalledTimes(1);
  });
});

describe("hook server closing after a rebuild (#2539)", () => {
  it("leaves a replaced socket, exiting without closing", async () => {
    const io = owned(entry(42), entry(43));
    const { net, server, connect } = fakeNet();
    await listenForHooks({
      socket: "/run/kore-hook/a.sock",
      net,
      answer: () => Promise.resolve({ reply: "bye", close: true }),
      ...io,
    });
    const connection = fakeConnection();
    connect(connection);
    connection.emit("end");
    await settle();
    expect(connection.written).toEqual(["bye"]);
    expect(server.close).not.toHaveBeenCalled();
    expect(io.exit).toHaveBeenCalledTimes(1);
  });
});
