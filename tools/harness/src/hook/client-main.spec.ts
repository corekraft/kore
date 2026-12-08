import { beforeEach, describe, expect, it, vi } from "vitest";
import { askServer, sessionOf, socketFor } from "./serve-client.js";
import { socketDirFor, trustSocket, type TrustEntry } from "./socket-trust.js";
import { clientMain, type ClientIo } from "./client-main.js";

vi.mock("./serve-client.js", () => ({
  askServer: vi.fn(),
  sessionOf: vi.fn(),
  socketFor: vi.fn(),
}));
vi.mock("./socket-trust.js", () => ({
  socketDirFor: vi.fn(),
  trustSocket: vi.fn(),
}));

const BUNDLE = "/repo/skills/bin/harness.mjs";
const DIR = "/run/user/1001/kore-hook";
const SOCKET = `${DIR}/kore-hook-abc.sock`;

function socketEntry(
  overrides: Partial<{ dev: number; ino: number; uid: number }> = {},
): TrustEntry {
  return {
    uid: overrides.uid ?? 1001,
    mode: 0o140755,
    dev: overrides.dev ?? 7,
    ino: overrides.ino ?? 42,
    isDirectory: () => false,
    isSocket: () => true,
  };
}
const PROBED = socketEntry();

function ioWith(overrides: Partial<ClientIo> = {}): ClientIo {
  return {
    net: { connect: vi.fn() },
    timers: { set: vi.fn(), clear: vi.fn() },
    timeoutMs: 2000,
    tmpdir: "/tmp",
    runtimeDir: "/run/user/1001",
    uid: 1001,
    lstat: vi.fn(),
    mkdir: vi.fn(),
    cwd: "/repo/worktree",
    env: { CLAUDE_PROJECT_DIR: "/repo/worktree" },
    cpuMs: () => 88.5,
    readStdin: () => Promise.resolve('{"tool_name":"Bash"}'),
    unlink: vi.fn(),
    startServer: vi.fn(),
    runBundle: vi.fn(() => ({
      kind: "ran" as const,
      output: { code: 2, stdout: "", stderr: "blocked\n" },
    })),
    ...overrides,
  };
}

const OUTPUT = { code: 0, stdout: "served\n", stderr: "" };

beforeEach(() => {
  vi.mocked(socketDirFor).mockReturnValue(DIR);
  vi.mocked(socketFor).mockReturnValue(SOCKET);
  vi.mocked(sessionOf).mockReturnValue("");
  vi.mocked(trustSocket).mockReturnValue({ kind: "trusted", entry: PROBED });
  vi.mocked(askServer).mockResolvedValue({ kind: "unavailable" });
});

describe("the client's server per session", () => {
  it("asks the server of the session its hook input names, so sessions do not queue behind each other", async () => {
    vi.mocked(sessionOf).mockReturnValue("s-1");
    const stdin = '{"session_id":"s-1"}';
    await clientMain(
      [BUNDLE, "hook", "guard"],
      ioWith({ readStdin: () => Promise.resolve(stdin) }),
    );
    expect(sessionOf).toHaveBeenCalledWith(stdin);
    expect(socketFor).toHaveBeenCalledWith(BUNDLE, DIR, "s-1");
  });
});

describe("the client when the server answers", () => {
  it("returns the server's output, without starting a server or running the bundle", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "output", output: OUTPUT });
    const io = ioWith();
    expect(await clientMain([BUNDLE, "hook", "guard"], io)).toEqual(OUTPUT);
    expect(io.startServer).not.toHaveBeenCalled();
    expect(io.runBundle).not.toHaveBeenCalled();
  });

  it("sends the harness arguments, the caller's directory, environment, stdin and CPU so far", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "output", output: OUTPUT });
    await clientMain([BUNDLE, "hook", "feedback", "post-edit"], ioWith());
    expect(socketDirFor).toHaveBeenCalledWith("/run/user/1001", 1001, "/tmp");
    expect(socketFor).toHaveBeenCalledWith(BUNDLE, DIR, "");
    expect(askServer).toHaveBeenCalledWith(
      {
        argv: ["hook", "feedback", "post-edit"],
        cwd: "/repo/worktree",
        env: { CLAUDE_PROJECT_DIR: "/repo/worktree" },
        stdin: '{"tool_name":"Bash"}',
        clientMs: 88.5,
      },
      SOCKET,
      expect.objectContaining({ timeoutMs: 2000 }),
    );
  });
});

describe("the client when no server answers", () => {
  it("starts a server when none listens, then runs the bundle with the same stdin", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "absent" });
    const io = ioWith();
    expect(await clientMain([BUNDLE, "hook", "guard"], io)).toEqual({
      code: 2,
      stdout: "",
      stderr: "blocked\n",
    });
    expect(io.unlink).not.toHaveBeenCalled();
    expect(io.startServer).toHaveBeenCalledWith(BUNDLE, SOCKET);
    expect(io.runBundle).toHaveBeenCalledWith(
      BUNDLE,
      ["hook", "guard"],
      '{"tool_name":"Bash"}',
    );
  });

  it("removes the stale socket it probed, once it finds it unchanged, starts a server, then runs the bundle", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "stale" });
    const io = ioWith({ lstat: vi.fn(() => socketEntry()) });
    await clientMain([BUNDLE, "hook", "guard"], io);
    expect(io.lstat).toHaveBeenCalledWith(SOCKET);
    expect(io.unlink).toHaveBeenCalledWith(SOCKET);
    expect(io.startServer).toHaveBeenCalledWith(BUNDLE, SOCKET);
    expect(io.runBundle).toHaveBeenCalledTimes(1);
  });
  it("runs the bundle and starts nothing when the server is unavailable, as a slow or crashed one is", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "unavailable" });
    const io = ioWith();
    await clientMain([BUNDLE, "hook", "guard"], io);
    expect(io.unlink).not.toHaveBeenCalled();
    expect(io.startServer).not.toHaveBeenCalled();
    expect(io.runBundle).toHaveBeenCalledTimes(1);
  });
});

describe("the client when the bundle cannot be run", () => {
  it("exits 1 with the error and the rebuild fix when the bundle's program is missing, so the guard still fails closed", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "unavailable" });
    const io = ioWith({
      runBundle: vi.fn(() => ({
        kind: "failed" as const,
        code: "ENOENT",
        message: "spawnSync node ENOENT",
      })),
    });
    expect(await clientMain([BUNDLE, "hook", "guard"], io)).toEqual({
      code: 1,
      stdout: "",
      stderr: `[hook] could not run the harness bundle at ${BUNDLE}: spawnSync node ENOENT. Fix: run \`npm ci --prefix tools/harness && mise run harness-build\`.\n`,
    });
  });

  it.each([
    ["EAGAIN", "spawnSync node EAGAIN"],
    ["ENOMEM", "spawnSync node ENOMEM"],
  ])(
    "exits 1 with the %s error and a retry fix, not a rebuild, when the host cannot start the bundle",
    async (code, message) => {
      vi.mocked(askServer).mockResolvedValue({ kind: "unavailable" });
      const io = ioWith({
        runBundle: vi.fn(() => ({ kind: "failed" as const, code, message })),
      });
      const output = await clientMain([BUNDLE, "hook", "guard"], io);
      expect(output).toEqual({
        code: 1,
        stdout: "",
        stderr: `[hook] could not run the harness bundle at ${BUNDLE}: ${message}. Fix: the host is short of processes or memory; retry once its load drops.\n`,
      });
      expect(output.stderr).not.toContain("harness-build");
    },
  );

  it("exits 1 with a fix that names the output limit when the bundle printed too much", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "unavailable" });
    const io = ioWith({
      runBundle: vi.fn(() => ({
        kind: "failed" as const,
        code: "ENOBUFS",
        message: "spawnSync node ENOBUFS",
      })),
    });
    expect((await clientMain([BUNDLE, "hook", "guard"], io)).stderr).toBe(
      `[hook] could not run the harness bundle at ${BUNDLE}: spawnSync node ENOBUFS. Fix: the hook printed more than the client reads; run \`node ${BUNDLE} hook guard\` directly to see its output.\n`,
    );
  });

  it("exits 1 with the error and a general fix when the error has no code", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "unavailable" });
    const io = ioWith({
      runBundle: vi.fn(() => ({
        kind: "failed" as const,
        code: undefined,
        message: "boom",
      })),
    });
    expect((await clientMain([BUNDLE, "hook", "guard"], io)).stderr).toBe(
      `[hook] could not run the harness bundle at ${BUNDLE}: boom. Fix: the host is short of processes or memory; retry once its load drops.\n`,
    );
  });
});

describe("the client when another client replaced the stale socket first", () => {
  it.each([
    ["a new socket now holds the path", socketEntry({ ino: 43 })],
    ["a socket on another device holds the path", socketEntry({ dev: 8 })],
    ["another user's socket holds the path", socketEntry({ uid: 0 })],
    ["the socket is already gone", undefined],
  ])(
    "leaves the socket and starts no server when %s, so the new server keeps its socket",
    async (_case, now) => {
      vi.mocked(askServer).mockResolvedValue({ kind: "stale" });
      const io = ioWith({ lstat: vi.fn(() => now) });
      expect(await clientMain([BUNDLE, "hook", "guard"], io)).toEqual({
        code: 2,
        stdout: "",
        stderr: "blocked\n",
      });
      expect(io.unlink).not.toHaveBeenCalled();
      expect(io.startServer).not.toHaveBeenCalled();
      expect(io.runBundle).toHaveBeenCalledTimes(1);
    },
  );

  it("leaves the socket when it cannot be read again, and still runs the bundle", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "stale" });
    const io = ioWith({
      lstat: vi.fn(() => {
        throw Object.assign(new Error("denied"), { code: "EACCES" });
      }),
    });
    await clientMain([BUNDLE, "hook", "guard"], io);
    expect(io.unlink).not.toHaveBeenCalled();
    expect(io.startServer).not.toHaveBeenCalled();
    expect(io.runBundle).toHaveBeenCalledTimes(1);
  });
});

describe("the client when the socket is not one it can trust", () => {
  it("checks the socket in its directory with this user's id and file calls, before it asks", async () => {
    const io = ioWith();
    await clientMain([BUNDLE, "hook", "guard"], io);
    expect(trustSocket).toHaveBeenCalledWith(DIR, SOCKET, {
      uid: 1001,
      lstat: io.lstat,
      mkdir: io.mkdir,
    });
  });

  it("runs only the bundle when the socket is refused: it asks nothing, removes nothing and starts nothing", async () => {
    vi.mocked(trustSocket).mockReturnValue({
      kind: "refused",
      reason: "not this user's",
    });
    const io = ioWith();
    expect(await clientMain([BUNDLE, "hook", "guard"], io)).toEqual({
      code: 2,
      stdout: "",
      stderr: "blocked\n",
    });
    expect(askServer).not.toHaveBeenCalled();
    expect(io.unlink).not.toHaveBeenCalled();
    expect(io.startServer).not.toHaveBeenCalled();
    expect(io.runBundle).toHaveBeenCalledWith(
      BUNDLE,
      ["hook", "guard"],
      '{"tool_name":"Bash"}',
    );
  });

  it("starts a server without asking when its trusted directory holds no socket, then runs the bundle", async () => {
    vi.mocked(trustSocket).mockReturnValue({ kind: "absent" });
    const io = ioWith();
    await clientMain([BUNDLE, "hook", "guard"], io);
    expect(askServer).not.toHaveBeenCalled();
    expect(io.startServer).toHaveBeenCalledWith(BUNDLE, SOCKET);
    expect(io.runBundle).toHaveBeenCalledTimes(1);
  });

  it("runs only the bundle when this user's id cannot be read, and checks no socket", async () => {
    const io = ioWith({ uid: undefined });
    await clientMain([BUNDLE, "hook", "guard"], io);
    expect(trustSocket).not.toHaveBeenCalled();
    expect(askServer).not.toHaveBeenCalled();
    expect(io.startServer).not.toHaveBeenCalled();
    expect(io.runBundle).toHaveBeenCalledTimes(1);
  });
});
