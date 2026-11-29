// The hook client's real adapters: the socket, the detached server start, the bundle run, the file removal and this process's CPU, with every Node module mocked.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { hookEnv } from "./client-env.js";
import { clientIo } from "./client-io.js";

vi.mock("node:child_process", () => ({ spawn: vi.fn(), spawnSync: vi.fn() }));
vi.mock("node:fs", () => ({
  lstatSync: vi.fn(),
  mkdirSync: vi.fn(),
  rmSync: vi.fn(),
}));
vi.mock("node:net", () => ({ connect: vi.fn() }));
vi.mock("node:os", () => ({ tmpdir: vi.fn() }));
vi.mock("./client-env.js", () => ({ hookEnv: vi.fn() }));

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
  it("starts a detached server for the bundle on the socket, with only the hook environment, and lets it outlive the call", () => {
    const child = { on: vi.fn(), unref: vi.fn() };
    vi.mocked(spawn).mockReturnValue(child as never);
    vi.mocked(hookEnv).mockReturnValue({ KORE_ROLE: "writer" });
    clientIo().startServer("/repo/harness.mjs", "/tmp/kore-hook.sock");
    expect(spawn).toHaveBeenCalledWith(
      process.execPath,
      ["/repo/harness.mjs", "--serve-hooks", "/tmp/kore-hook.sock"],
      { detached: true, stdio: "ignore", env: { KORE_ROLE: "writer" } },
    );
    expect(child.unref).toHaveBeenCalledTimes(1);
    const [, onError] = child.on.mock.calls[0] ?? [];
    expect(() => {
      (onError as () => void)();
    }).not.toThrow();
  });
});

describe("the client's bundle run", () => {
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
    expect(ran).toEqual({
      kind: "ran",
      output: { code: 2, stdout: "out", stderr: "blocked" },
    });
  });

  it("reads a bundle killed by a signal, with no status, as exit 1", () => {
    vi.mocked(spawnSync).mockReturnValue({
      status: null,
      stdout: "",
      stderr: "",
    } as never);
    expect(clientIo().runBundle("/repo/harness.mjs", [], "")).toEqual({
      kind: "ran",
      output: { code: 1, stdout: "", stderr: "" },
    });
  });

  it.each(["ENOENT", "EAGAIN", "ENOMEM", "ENOBUFS"])(
    "reports the %s error and its message when the bundle cannot be run",
    (code) => {
      vi.mocked(spawnSync).mockReturnValue({
        error: Object.assign(new Error(`spawnSync node ${code}`), { code }),
      } as never);
      expect(clientIo().runBundle("/repo/harness.mjs", [], "")).toEqual({
        kind: "failed",
        code,
        message: `spawnSync node ${code}`,
      });
    },
  );

  it("reports an error with no code by its message alone", () => {
    vi.mocked(spawnSync).mockReturnValue({
      error: new Error("spawn failed"),
    } as never);
    expect(clientIo().runBundle("/repo/harness.mjs", [], "")).toEqual({
      kind: "failed",
      code: undefined,
      message: "spawn failed",
    });
  });
});

describe("the client's checks of the socket directory", () => {
  it("reads a path's own entry, not a link's target", () => {
    const stat = { tag: "stat" };
    vi.mocked(lstatSync).mockReturnValue(stat as never);
    expect(clientIo().lstat("/run/user/1001/kore-hook")).toBe(stat);
    expect(lstatSync).toHaveBeenCalledWith("/run/user/1001/kore-hook");
  });

  it("reads a missing path as absent", () => {
    vi.mocked(lstatSync).mockImplementation(() => {
      throw Object.assign(new Error("missing"), { code: "ENOENT" });
    });
    expect(clientIo().lstat("/run/user/1001/kore-hook")).toBeUndefined();
  });

  it("passes on any other error reading a path, so the socket is refused", () => {
    vi.mocked(lstatSync).mockImplementation(() => {
      throw Object.assign(new Error("denied"), { code: "EACCES" });
    });
    expect(() => clientIo().lstat("/run/user/1001/kore-hook")).toThrow(
      "denied",
    );
  });

  it("creates the socket directory with the mode it is given", () => {
    clientIo().mkdir("/run/user/1001/kore-hook", 0o700);
    expect(mkdirSync).toHaveBeenCalledWith("/run/user/1001/kore-hook", {
      mode: 0o700,
    });
  });
});

describe("the client's stale socket", () => {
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

  it("sends the server only the environment a hook needs, as the filter keeps it", () => {
    vi.mocked(hookEnv).mockReturnValue({ KORE_ROLE: "writer" });
    expect(clientIo().env).toEqual({ KORE_ROLE: "writer" });
    expect(hookEnv).toHaveBeenCalledWith(process.env);
  });

  it("names this user's id and runtime directory", () => {
    vi.spyOn(process, "getuid").mockReturnValue(1001);
    vi.stubEnv("XDG_RUNTIME_DIR", "/run/user/1001");
    const io = clientIo();
    expect(io.uid).toBe(1001);
    expect(io.runtimeDir).toBe("/run/user/1001");
    vi.unstubAllEnvs();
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
