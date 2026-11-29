// The client's whole call: the server's output when it answers; otherwise a start of the server when none listens,
// then the bundle run; and only the bundle when the socket is not one the client can trust. The ask, the socket path
// and the trust check are mocks (ADR 0098).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { askServer, socketFor } from "./serve-client.js";
import { socketDirFor, trustSocket } from "./socket-trust.js";
import { clientMain, type ClientIo } from "./client-main.js";

vi.mock("./serve-client.js", () => ({
  askServer: vi.fn(),
  socketFor: vi.fn(),
}));
vi.mock("./socket-trust.js", () => ({
  socketDirFor: vi.fn(),
  trustSocket: vi.fn(),
}));

const BUNDLE = "/repo/skills/bin/harness.mjs";
const DIR = "/run/user/1001/kore-hook";
const SOCKET = `${DIR}/kore-hook-abc.sock`;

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
    runBundle: vi.fn(() => ({ code: 2, stdout: "", stderr: "blocked\n" })),
    ...overrides,
  };
}

const OUTPUT = { code: 0, stdout: "served\n", stderr: "" };

beforeEach(() => {
  vi.mocked(socketDirFor).mockReturnValue(DIR);
  vi.mocked(socketFor).mockReturnValue(SOCKET);
  vi.mocked(trustSocket).mockReturnValue({ kind: "trusted" });
  vi.mocked(askServer).mockResolvedValue({ kind: "unavailable" });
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
    expect(socketFor).toHaveBeenCalledWith(BUNDLE, DIR);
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

  it("removes the stale socket, starts a server, then runs the bundle", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "stale" });
    const io = ioWith();
    await clientMain([BUNDLE, "hook", "guard"], io);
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

  it("exits 1 with the reason when the bundle cannot be run, so a guard that cannot run still fails closed", async () => {
    vi.mocked(askServer).mockResolvedValue({ kind: "unavailable" });
    const io = ioWith({ runBundle: vi.fn(() => undefined) });
    expect(await clientMain([BUNDLE, "hook", "guard"], io)).toEqual({
      code: 1,
      stdout: "",
      stderr: `[hook] could not run the harness bundle at ${BUNDLE}. Fix: run \`npm ci --prefix tools/harness && mise run harness-build\`.\n`,
    });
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
