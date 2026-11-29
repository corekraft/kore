// The hook client's real adapters: the socket, the detached server start, the bundle run, the file removal and this process's CPU, with every Node module mocked.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { clientIo } from "./client-io.js";

vi.mock("node:child_process", () => ({ spawn: vi.fn(), spawnSync: vi.fn() }));
vi.mock("node:fs", () => ({ rmSync: vi.fn() }));
vi.mock("node:net", () => ({ connect: vi.fn() }));
vi.mock("node:os", () => ({ tmpdir: vi.fn() }));

beforeEach(() => {
  vi.mocked(tmpdir).mockReturnValue("/tmp");
});

describe("the client's socket and timers", () => {
  it("connects to the socket path it is given", () => {
    const socket = { tag: "socket" };
    vi.mocked(connect).mockReturnValue(socket as never);
    expect(clientIo().net.connect("/tmp/kore-hook.sock")).toBe(socket);
    expect(connect).toHaveBeenCalledWith("/tmp/kore-hook.sock");
  });

  it("sets and clears its timer through the process timers", () => {
    const set = vi
      .spyOn(globalThis, "setTimeout")
      .mockReturnValue("handle" as never);
    const clear = vi.spyOn(globalThis, "clearTimeout").mockReturnValue();
    const callback = () => undefined;
    const io = clientIo();
    expect(io.timers.set(callback, 2000)).toBe("handle");
    expect(set).toHaveBeenCalledWith(callback, 2000);
    io.timers.clear("handle");
    expect(clear).toHaveBeenCalledWith("handle");
  });

  it("takes its timeout and temporary directory from the constants and the host", () => {
    const io = clientIo();
    expect(io.timeoutMs).toBe(2000);
    expect(io.tmpdir).toBe("/tmp");
  });
});

describe("the client's processes and files", () => {
  it("starts a detached server for the bundle on the socket, and lets it outlive the call", () => {
    const child = { on: vi.fn(), unref: vi.fn() };
    vi.mocked(spawn).mockReturnValue(child as never);
    clientIo().startServer("/repo/harness.mjs", "/tmp/kore-hook.sock");
    expect(spawn).toHaveBeenCalledWith(
      process.execPath,
      ["/repo/harness.mjs", "--serve-hooks", "/tmp/kore-hook.sock"],
      { detached: true, stdio: "ignore" },
    );
    expect(child.unref).toHaveBeenCalledTimes(1);
    const [, onError] = child.on.mock.calls[0] ?? [];
    expect(() => {
      (onError as () => void)();
    }).not.toThrow();
  });

  it("runs the bundle with the stdin given, and returns its output and code", () => {
    vi.mocked(spawnSync).mockReturnValue({
      status: 2,
      stdout: "out",
      stderr: "blocked",
    } as never);
    const ran = clientIo().runBundle(
      "/repo/harness.mjs",
      ["hook", "guard"],
      "{}",
    );
    expect(spawnSync).toHaveBeenCalledWith(
      process.execPath,
      ["/repo/harness.mjs", "hook", "guard"],
      expect.objectContaining({ input: "{}", encoding: "utf8" }),
    );
    expect(ran).toEqual({ code: 2, stdout: "out", stderr: "blocked" });
  });

  it("reads a bundle killed by a signal, with no status, as exit 1", () => {
    vi.mocked(spawnSync).mockReturnValue({
      status: null,
      stdout: "",
      stderr: "",
    } as never);
    expect(clientIo().runBundle("/repo/harness.mjs", [], "")).toEqual({
      code: 1,
      stdout: "",
      stderr: "",
    });
  });

  it("reports no run when the bundle cannot be started", () => {
    vi.mocked(spawnSync).mockReturnValue({
      error: new Error("spawn failed"),
    } as never);
    expect(clientIo().runBundle("/repo/harness.mjs", [], "")).toBeUndefined();
  });

  it("removes a stale socket file, and does not fail when it is already gone", () => {
    clientIo().unlink("/tmp/kore-hook.sock");
    expect(rmSync).toHaveBeenCalledWith("/tmp/kore-hook.sock", { force: true });
  });
});

describe("the client's own process", () => {
  it("reads its CPU in milliseconds, user and system together", () => {
    vi.spyOn(process, "cpuUsage").mockReturnValue({ user: 2000, system: 500 });
    expect(clientIo().cpuMs()).toBe(2.5);
  });

  it("gives its environment as text values only, with no unset variable", () => {
    const env = clientIo().env;
    expect(Object.values(env).every((value) => typeof value === "string")).toBe(
      true,
    );
  });

  it("reads its standard input to the end, as text", async () => {
    vi.spyOn(process, "stdin", "get").mockReturnValue({
      [Symbol.asyncIterator]: async function* () {
        yield Buffer.from('{"tool_name"');
        yield Buffer.from(':"Bash"}');
      },
    } as never);
    expect(await clientIo().readStdin()).toBe('{"tool_name":"Bash"}');
  });
});
