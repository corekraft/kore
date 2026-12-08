import { beforeEach, describe, expect, it, vi } from "vitest";
import { serveHooks, type ServeIo } from "./serve-hooks.js";
import { listenForHooks, type ListenOptions } from "./serve-listen.js";
import { CLIENT_WAIT_MS } from "./serve-protocol.js";
import {
  CHECKOUT_CHECK_MS,
  SERVE_IDLE_MS,
  watchLifetime,
  type LifetimeOptions,
} from "./serve-lifetime.js";

vi.mock("./serve-listen.js", () => ({ listenForHooks: vi.fn() }));
vi.mock("./serve-lifetime.js", () => ({
  SERVE_IDLE_MS: 600_000,
  CHECKOUT_CHECK_MS: 60_000,
  watchLifetime: vi.fn(),
}));

const touch = vi.fn();
const stop = vi.fn();

beforeEach(() => {
  vi.mocked(listenForHooks).mockResolvedValue({ stop });
  vi.mocked(watchLifetime).mockReturnValue({ touch });
});

function io(): ServeIo {
  return {
    net: { createServer: vi.fn() },
    answer: vi.fn(),
    lstat: vi.fn(),
    exit: vi.fn(),
    now: vi.fn(),
    timers: { set: vi.fn(), clear: vi.fn() },
    checkoutExists: vi.fn(),
  };
}

const listenOptions = (): ListenOptions => {
  const options = vi.mocked(listenForHooks).mock.calls[0]?.[0];
  if (options === undefined) {
    throw new Error("the server did not listen");
  }
  return options;
};

const lifetimeOptions = (): LifetimeOptions => {
  const options = vi.mocked(watchLifetime).mock.calls[0]?.[0];
  if (options === undefined) {
    throw new Error("the server watched no lifetime");
  }
  return options;
};

describe("serving hooks", () => {
  it("listens on the socket with the net module, the answers, the socket file and the exit it is given", async () => {
    const given = io();
    await serveHooks("/run/kore-hook/a.sock", given);
    expect(listenForHooks).toHaveBeenCalledWith(
      expect.objectContaining({
        socket: "/run/kore-hook/a.sock",
        net: given.net,
        answer: given.answer,
        lstat: given.lstat,
        exit: given.exit,
      }),
    );
  });

  it("drops requests that waited longer than a client waits for its answer, on the clock it is given", async () => {
    const given = io();
    await serveHooks("s", given);
    expect(listenOptions()).toEqual(
      expect.objectContaining({ now: given.now, staleMs: CLIENT_WAIT_MS }),
    );
  });

  it("watches its lifetime once listening, with the idle period, the check gap, the timers and the checkout check", async () => {
    const given = io();
    await serveHooks("s", given);
    expect(lifetimeOptions()).toEqual(
      expect.objectContaining({
        timers: given.timers,
        idleMs: SERVE_IDLE_MS,
        checkMs: CHECKOUT_CHECK_MS,
        checkoutExists: given.checkoutExists,
      }),
    );
  });

  it("stops the listening server when its lifetime ends", async () => {
    await serveHooks("s", io());
    expect(stop).not.toHaveBeenCalled();
    lifetimeOptions().stop("idle");
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("starts the idle period again on each request", async () => {
    await serveHooks("s", io());
    listenOptions().onRequest();
    expect(touch).toHaveBeenCalledTimes(1);
  });
});

describe("serving hooks when the socket cannot be listened on", () => {
  it("stops quietly, watching no lifetime, when another server already holds the socket", async () => {
    vi.mocked(listenForHooks).mockRejectedValueOnce(
      Object.assign(new Error("listen EADDRINUSE"), { code: "EADDRINUSE" }),
    );
    await expect(serveHooks("s", io())).resolves.toBeUndefined();
    expect(watchLifetime).not.toHaveBeenCalled();
  });

  it("rethrows any other listen error", async () => {
    const error = new Error("listen EACCES: permission denied");
    vi.mocked(listenForHooks).mockRejectedValueOnce(error);
    await expect(serveHooks("s", io())).rejects.toBe(error);
    expect(watchLifetime).not.toHaveBeenCalled();
  });
});
