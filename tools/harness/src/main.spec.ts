// The harness entry point: it hands the command line to the CLI with the real runtime adapters
// and turns the outcome into the process exit code. Every import is mocked: the CLI, hook and runtime barrels,
// and the node:fs, node:url and node:net modules the served bundle uses (ADR 0098).
// Docs: infra/plans/14-test-tiers.md#step-1-foundations

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { HookRequest, Serving } from "./hook/index.js";

const runtime = vi.hoisted(() => {
  class ProcessRunnerDouble {}
  return {
    ProcessRunnerDouble,
    clock: { tag: "clock" },
    fs: { tag: "fs" },
    ids: { tag: "ids" },
    hostLoad: { tag: "hostLoad" },
    links: { tag: "links" },
  };
});

// The bundle's own file: its path and its stat, read for the served bundle's fingerprint. The socket module is
// handed to the (mocked) listener untouched.
const node = vi.hoisted(() => ({
  statSync: vi.fn(),
  fileURLToPath: vi.fn(),
  net: { tag: "net" },
}));

vi.mock("node:fs", () => ({ statSync: node.statSync }));
vi.mock("node:url", () => ({ fileURLToPath: node.fileURLToPath }));
vi.mock("node:net", () => node.net);
vi.mock("./cli/index.js", () => ({
  run: vi.fn(),
  domains: { tag: "domains" },
}));
vi.mock("./hook/index.js", () => ({
  SERVE_FLAG: "--serve-hooks",
  answerRequest: vi.fn(),
  listenForHooks: vi.fn(),
}));
vi.mock("./runtime/index.js", () => ({
  ProcessRunner: runtime.ProcessRunnerDouble,
  nodeFileSystem: runtime.fs,
  nodeLinks: runtime.links,
  readStdin: vi.fn(),
  resolveRoot: vi.fn(),
  systemClock: runtime.clock,
  systemHostLoad: runtime.hostLoad,
  systemIds: runtime.ids,
}));

const savedArgv = process.argv;
const savedExitCode = process.exitCode;
let stderr: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  node.fileURLToPath.mockReturnValue("/bundle/harness.mjs");
  node.statSync.mockReturnValue({ mtimeMs: 1000, size: 1 });
  process.exitCode = undefined;
  stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
});

afterEach(() => {
  process.argv = savedArgv;
  process.exitCode = savedExitCode;
});

/** Imports the entry point fresh, with the command line and the CLI's outcome set beforehand. */
async function startHarness(argv: string[], outcome: () => Promise<number>) {
  process.argv = ["node", "/bundle/harness.mjs", ...argv];
  vi.resetModules();
  const cli = await import("./cli/index.js");
  vi.mocked(cli.run).mockImplementation(outcome);
  await import("./main.js");
  return vi.mocked(cli.run);
}

test("the entry point hands the CLI the arguments after the script name", async () => {
  const run = await startHarness(["session", "notify", "w3:p1"], async () => 0);

  expect(run).toHaveBeenCalledTimes(1);
  expect(run.mock.calls[0]?.[0]).toEqual(["session", "notify", "w3:p1"]);
});

test("the entry point wires the real runtime adapters, the environment and the working directory into the CLI", async () => {
  const run = await startHarness(["plan"], async () => 0);

  expect(run).toHaveBeenCalledWith(
    ["plan"],
    expect.objectContaining({
      runner: expect.any(runtime.ProcessRunnerDouble),
      clock: runtime.clock,
      fs: runtime.fs,
      ids: runtime.ids,
      hostLoad: runtime.hostLoad,
      links: runtime.links,
      bundleUrl: expect.stringMatching(/\/main\.ts$/),
      commands: { tag: "domains" },
      env: process.env,
      cwd: process.cwd(),
    }),
  );
});

test("the process exits with the code the CLI returns", async () => {
  await startHarness(["hook", "guard"], async () => 3);

  expect(process.exitCode).toBe(3);
  expect(stderr).not.toHaveBeenCalled();
});

test("the process exits 0 when the CLI succeeds", async () => {
  await startHarness(["kb", "check"], async () => 0);

  expect(process.exitCode).toBe(0);
});

test("a thrown error prints its message alone to stderr and exits 1", async () => {
  await startHarness(["bogus"], () =>
    Promise.reject(new Error("unknown command: bogus")),
  );

  expect(stderr).toHaveBeenCalledWith("unknown command: bogus\n");
  expect(process.exitCode).toBe(1);
});

test("a rejection that is not an Error prints its text to stderr and exits 1", async () => {
  await startHarness(["bogus"], () => Promise.reject("plain failure"));

  expect(stderr).toHaveBeenCalledWith("plain failure\n");
  expect(process.exitCode).toBe(1);
});

test("the serve flag listens on the socket it names, and runs no CLI command (#2354)", async () => {
  process.argv = [
    "node",
    "/bundle/harness.mjs",
    "--serve-hooks",
    "/tmp/kore-hook-test.sock",
  ];
  vi.resetModules();
  const cli = await import("./cli/index.js");
  const hook = await import("./hook/index.js");
  await import("./main.js");

  expect(hook.listenForHooks).toHaveBeenCalledWith(
    expect.objectContaining({
      socket: "/tmp/kore-hook-test.sock",
      net: expect.objectContaining({ tag: "net" }),
    }),
  );
  expect(cli.run).not.toHaveBeenCalled();
});

/** Starts the entry point with the serve flag and returns the callbacks its answers are given. */
async function startServer(): Promise<Serving> {
  process.argv = [
    "node",
    "/bundle/harness.mjs",
    "--serve-hooks",
    "/tmp/kore-hook-test.sock",
  ];
  vi.resetModules();
  const hook = await import("./hook/index.js");
  await import("./main.js");
  const options = vi.mocked(hook.listenForHooks).mock.calls[0]?.[0];
  await options?.answer("");
  const serving = vi.mocked(hook.answerRequest).mock.calls[0]?.[2];
  if (serving === undefined) {
    throw new Error("the entry point did not hand its answers the callbacks");
  }
  return serving;
}

/** One served request: the call's own directory, environment, stdin and CPU so far. */
function request(overrides: Partial<HookRequest> = {}): HookRequest {
  return {
    argv: ["hook", "guard"],
    cwd: "/work/a",
    env: { ONLY: "a" },
    stdin: '{"tool_name":"Bash"}',
    clientMs: 0,
    ...overrides,
  };
}

describe("a served request runs in its own environment (#2354)", () => {
  beforeEach(() => {
    process.env.KORE_SERVER_KEEP = "kept";
  });

  afterEach(() => {
    delete process.env.KORE_SERVER_KEEP;
    delete process.env.ONLY;
  });

  test("each request runs with its own environment and directory, not the server's", async () => {
    const serving = await startServer();
    const cli = await import("./cli/index.js");
    const seen: unknown[] = [];
    vi.mocked(cli.run).mockImplementation(async (argv, deps) => {
      seen.push({ argv, env: { ...process.env }, cwd: deps.cwd });
      return 0;
    });

    await serving.execute(
      request({ argv: ["hook", "guard"], cwd: "/work/a", env: { ONLY: "a" } }),
    );
    await serving.execute(
      request({
        argv: ["hook", "feedback", "post-edit"],
        cwd: "/work/b",
        env: { ONLY: "b" },
      }),
    );

    expect(seen).toEqual([
      { argv: ["hook", "guard"], env: { ONLY: "a" }, cwd: "/work/a" },
      {
        argv: ["hook", "feedback", "post-edit"],
        env: { ONLY: "b" },
        cwd: "/work/b",
      },
    ]);
  });

  test("the server's environment is restored after a request that succeeds", async () => {
    const serving = await startServer();
    const cli = await import("./cli/index.js");
    vi.mocked(cli.run).mockResolvedValue(0);

    await serving.execute(request({ env: { ONLY: "a" } }));

    expect(process.env.ONLY).toBeUndefined();
    expect(process.env.KORE_SERVER_KEEP).toBe("kept");
  });

  test("the server's environment is restored when a request throws, and the error reaches the caller", async () => {
    const serving = await startServer();
    const cli = await import("./cli/index.js");
    vi.mocked(cli.run).mockRejectedValue(new Error("boom"));

    await expect(
      serving.execute(request({ env: { ONLY: "a" } })),
    ).rejects.toThrow("boom");

    expect(process.env.ONLY).toBeUndefined();
    expect(process.env.KORE_SERVER_KEEP).toBe("kept");
  });
});

describe("a served request returns its output and is charged its CPU (#2354)", () => {
  test("the result carries what the run printed and the exit code it gave", async () => {
    const serving = await startServer();
    const cli = await import("./cli/index.js");
    vi.mocked(cli.run).mockImplementation(async (_argv, deps) => {
      deps.stdout("out\n");
      deps.stderr("warn\n");
      return 2;
    });

    expect(await serving.execute(request())).toEqual({
      code: 2,
      stdout: "out\n",
      stderr: "warn\n",
    });
  });

  test("the run reads the stdin the request carries", async () => {
    const serving = await startServer();
    const cli = await import("./cli/index.js");
    let read = "";
    vi.mocked(cli.run).mockImplementation(async (_argv, deps) => {
      read = await deps.stdin();
      return 0;
    });

    await serving.execute(request({ stdin: '{"tool_name":"Edit"}' }));

    expect(read).toBe('{"tool_name":"Edit"}');
  });

  test("the run is charged the client's CPU so far, as a cold run starts with the process", async () => {
    const serving = await startServer();
    const cli = await import("./cli/index.js");
    let charged = 0;
    vi.mocked(cli.run).mockImplementation(async (_argv, deps) => {
      charged = deps.cpuMs?.() ?? 0;
      return 0;
    });

    await serving.execute(request({ clientMs: 500 }));

    expect(charged).toBeGreaterThanOrEqual(500);
  });
});

describe("a served bundle knows when it has been rebuilt (#2354)", () => {
  test("its fingerprint is the bundle file's own modification time and size", async () => {
    node.statSync.mockReturnValue({
      mtimeMs: 1700,
      size: 42,
    });
    const serving = await startServer();

    expect(serving.fingerprint()).toBe("1700:42");
    expect(node.fileURLToPath).toHaveBeenCalledWith(
      expect.stringMatching(/\/main\.ts$/),
    );
    expect(node.statSync).toHaveBeenCalledWith("/bundle/harness.mjs");
  });

  test("a rebuild that changes the bundle's size changes its fingerprint", async () => {
    node.statSync.mockReturnValue({ mtimeMs: 1700, size: 42 });
    const serving = await startServer();
    const before = serving.fingerprint();
    node.statSync.mockReturnValue({ mtimeMs: 1700, size: 43 });

    expect(serving.fingerprint()).not.toBe(before);
  });
});

/** Starts the entry point with the serve flag, its socket listen rejecting with `error`. */
async function startListening(error: unknown): Promise<void> {
  process.argv = [
    "node",
    "/bundle/harness.mjs",
    "--serve-hooks",
    "/tmp/kore-hook-test.sock",
  ];
  vi.resetModules();
  const hook = await import("./hook/index.js");
  vi.mocked(hook.listenForHooks).mockRejectedValueOnce(error);
  await import("./main.js");
}

describe("the serve flag when the socket cannot be listened on (#2354)", () => {
  test("stops quietly when another server already holds the socket", async () => {
    await startListening(
      Object.assign(new Error("listen EADDRINUSE: address already in use"), {
        code: "EADDRINUSE",
      }),
    );

    expect(stderr).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });

  test("prints any other listen error and exits 1", async () => {
    await startListening(new Error("listen EACCES: permission denied"));

    expect(stderr).toHaveBeenCalledWith("listen EACCES: permission denied\n");
    expect(process.exitCode).toBe(1);
  });
});
