// The client's ask of the resident server: its output, or why it could not answer. The socket, the timers,
// the digest and the reply parser are fakes (ADR 0098).
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  askServer,
  socketFor,
  type ClientNet,
  type ClientSocket,
} from "./serve-client.js";
import { parseReply, type HookRequest } from "./serve-protocol.js";

vi.mock("node:crypto", () => ({ createHash: vi.fn() }));
vi.mock("./serve-protocol.js", () => ({ parseReply: vi.fn() }));

beforeEach(() => {
  vi.mocked(parseReply).mockReset();
});

const REQUEST: HookRequest = {
  argv: ["hook", "guard"],
  cwd: "/repo",
  env: {},
  stdin: '{"tool_name":"Bash"}',
};

type Handler = (...args: unknown[]) => void;

/** A fake socket: records the request sent, and lets the spec emit its events. */
function fakeSocket() {
  const handlers = new Map<string, Handler>();
  const socket = {
    sent: [] as string[],
    destroyed: false,
    setEncoding: vi.fn(),
    on: vi.fn((event: string, handler: Handler) => {
      handlers.set(event, handler);
      return socket;
    }),
    end: vi.fn((data?: string) => {
      if (data !== undefined) {
        socket.sent.push(data);
      }
    }),
    destroy: vi.fn(() => {
      socket.destroyed = true;
    }),
    emit: (event: string, ...args: unknown[]) => handlers.get(event)?.(...args),
  };
  return socket;
}

/** A fake timer: records the callback, so the spec fires or clears it on purpose. */
function fakeTimers() {
  const pending: Array<{ callback: () => void; cleared: boolean }> = [];
  return {
    pending,
    timers: {
      set: vi.fn((callback: () => void) => {
        const entry = { callback, cleared: false };
        pending.push(entry);
        return entry;
      }),
      clear: vi.fn((handle: unknown) => {
        (handle as { cleared: boolean }).cleared = true;
      }),
    },
  };
}

/** Starts an ask against a fake socket and returns the socket, timers and outcome promise. */
function askWith(options: { timeoutMs?: number } = {}) {
  const socket = fakeSocket();
  const { timers, pending } = fakeTimers();
  const net: ClientNet = {
    connect: vi.fn(() => socket as unknown as ClientSocket),
  };
  const outcome = askServer(REQUEST, "/tmp/kore-hook.sock", {
    net,
    timers,
    timeoutMs: options.timeoutMs ?? 2000,
  });
  return { socket, net, timers, pending, outcome };
}

describe("asking the hook server for its reply", () => {
  it("connects to the socket and sends the request, then ends its side", () => {
    const { socket, net } = askWith();
    expect(net.connect).toHaveBeenCalledWith("/tmp/kore-hook.sock");
    socket.emit("connect");
    expect(socket.sent).toEqual([JSON.stringify(REQUEST)]);
  });

  it("reads the reply from every chunk the server wrote, once the server ends", async () => {
    vi.mocked(parseReply).mockReturnValue({ kind: "decline" });
    const { socket, outcome } = askWith();
    socket.emit("connect");
    socket.emit("data", "first half,");
    socket.emit("data", "second half");
    expect(parseReply).not.toHaveBeenCalled();
    socket.emit("end");
    await outcome;
    expect(parseReply).toHaveBeenCalledWith("first half,second half");
  });

  it("returns the server's output when it answers in time", async () => {
    vi.mocked(parseReply).mockReturnValue({
      kind: "output",
      code: 2,
      stdout: "",
      stderr: "no\n",
    });
    const { socket, outcome } = askWith();
    socket.emit("connect");
    socket.emit("data", "the reply");
    socket.emit("end");
    expect(await outcome).toEqual({
      kind: "output",
      output: { code: 2, stdout: "", stderr: "no\n" },
    });
  });

  it("is unavailable when the server declines the request", async () => {
    vi.mocked(parseReply).mockReturnValue({ kind: "decline" });
    const { socket, outcome } = askWith();
    socket.emit("connect");
    socket.emit("data", "the reply");
    socket.emit("end");
    expect(await outcome).toEqual({ kind: "unavailable" });
  });

  it("is unavailable when the reply is not one it can read", async () => {
    vi.mocked(parseReply).mockReturnValue(undefined);
    const { socket, outcome } = askWith();
    socket.emit("connect");
    socket.emit("data", "garbage");
    socket.emit("end");
    expect(await outcome).toEqual({ kind: "unavailable" });
  });

  it("clears its timer once the server has answered", async () => {
    vi.mocked(parseReply).mockReturnValue({ kind: "decline" });
    const { socket, outcome, pending, timers } = askWith();
    socket.emit("connect");
    socket.emit("data", "the reply");
    socket.emit("end");
    await outcome;
    expect(timers.clear).toHaveBeenCalledWith(pending[0]);
    expect(pending[0]?.cleared).toBe(true);
  });
});

describe("asking the hook server when it cannot answer", () => {
  it("is absent when no socket exists, and stale when the socket refuses", async () => {
    const absent = askWith();
    absent.socket.emit("error", { code: "ENOENT" });
    expect(await absent.outcome).toEqual({ kind: "absent" });
    const stale = askWith();
    stale.socket.emit("error", { code: "ECONNREFUSED" });
    expect(await stale.outcome).toEqual({ kind: "stale" });
  });

  it("is unavailable on any other connection error", async () => {
    const { socket, outcome } = askWith();
    socket.emit("error", new Error("odd"));
    expect(await outcome).toEqual({ kind: "unavailable" });
  });

  it("is unavailable when the connection closes before a reply, a crashed server", async () => {
    const { socket, outcome } = askWith();
    socket.emit("connect");
    socket.emit("close");
    expect(await outcome).toEqual({ kind: "unavailable" });
  });

  it("is unavailable and drops the connection when no reply comes in time, a slow server", async () => {
    const { socket, outcome, pending, timers } = askWith({ timeoutMs: 2000 });
    expect(timers.set).toHaveBeenCalledWith(expect.any(Function), 2000);
    pending[0]?.callback();
    expect(socket.destroyed).toBe(true);
    expect(await outcome).toEqual({ kind: "unavailable" });
  });
});

describe("the hook server's socket path", () => {
  beforeEach(async () => {
    const { createHash } = await import("node:crypto");
    vi.mocked(createHash).mockImplementation(
      () =>
        ({
          update: () => ({ digest: () => "0123456789abcdef9999" }),
        }) as unknown as ReturnType<typeof createHash>,
    );
  });

  it("is one socket per bundle, named by its digest alone in the socket directory", () => {
    expect(
      socketFor("/repo/skills/bin/harness.mjs", "/run/user/1001/kore-hook"),
    ).toBe("/run/user/1001/kore-hook/0123456789abcdef.sock");
  });

  it("keeps a trailing slash on the socket directory from doubling", () => {
    expect(socketFor("/repo/skills/bin/harness.mjs", "/tmp/kore-hook-1/")).toBe(
      "/tmp/kore-hook-1/0123456789abcdef.sock",
    );
  });
});
