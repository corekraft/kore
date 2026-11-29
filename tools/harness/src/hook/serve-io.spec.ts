// The resident hook server's real adapters (#2539): the socket module, the socket file, the process exit, timers
// that never hold the process open, and the check of the checkout's directory, with every Node module mocked.
import { describe, expect, it, vi } from "vitest";
import { existsSync, lstatSync } from "node:fs";
import * as net from "node:net";
import { fileURLToPath } from "node:url";
import { serveIo } from "./serve-io.js";

vi.mock("node:fs", () => ({ existsSync: vi.fn(), lstatSync: vi.fn() }));
vi.mock("node:net", () => ({ createServer: vi.fn() }));
vi.mock("node:url", () => ({ fileURLToPath: vi.fn() }));

const BUNDLE = "file:///repo/skills/bin/harness.mjs";

describe("the server's socket and process", () => {
  it("creates its server through the net module", () => {
    expect(serveIo(BUNDLE).net.createServer).toBe(net.createServer);
  });

  it("reads the socket path's own entry, and undefined rather than an error when it is absent", () => {
    const entry = { ino: 42 };
    vi.mocked(lstatSync).mockReturnValue(entry as never);
    expect(serveIo(BUNDLE).lstat("/run/kore-hook/a.sock")).toBe(entry);
    expect(lstatSync).toHaveBeenCalledWith("/run/kore-hook/a.sock", {
      throwIfNoEntry: false,
    });
  });

  it("exits the process with code 0, so the server's socket is not closed and its path is left alone", () => {
    const exit = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);
    serveIo(BUNDLE).exit();
    expect(exit).toHaveBeenCalledWith(0);
  });
});

describe("the server's timers", () => {
  it("sets timers that do not keep the process alive, and clears them", () => {
    // A real timer's unref returns the timer itself.
    const handle: { unref: () => unknown } = { unref: vi.fn(() => handle) };
    const set = vi
      .spyOn(globalThis, "setTimeout")
      .mockReturnValue(handle as never);
    const clear = vi.spyOn(globalThis, "clearTimeout").mockReturnValue();
    const callback = () => undefined;
    const { timers } = serveIo(BUNDLE);
    expect(timers.set(callback, 600_000)).toBe(handle);
    expect(set).toHaveBeenCalledWith(callback, 600_000);
    expect(handle.unref).toHaveBeenCalledTimes(1);
    timers.clear(handle);
    expect(clear).toHaveBeenCalledWith(handle);
  });
});

describe("the checkout check", () => {
  it("checks the checkout the bundle lives in, two directories above it", () => {
    vi.mocked(fileURLToPath).mockReturnValue("/repo/");
    vi.mocked(existsSync).mockReturnValue(true);
    expect(serveIo(BUNDLE).checkoutExists()).toBe(true);
    expect(fileURLToPath).toHaveBeenCalledWith(new URL("file:///repo/"));
    expect(existsSync).toHaveBeenCalledWith("/repo/");
  });

  it("reports the checkout gone once its directory is removed", () => {
    vi.mocked(fileURLToPath).mockReturnValue("/repo/");
    vi.mocked(existsSync).mockReturnValue(false);
    expect(serveIo(BUNDLE).checkoutExists()).toBe(false);
  });
});
