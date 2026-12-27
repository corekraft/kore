import { beforeEach, describe, expect, it, vi } from "vitest";
import { readOverlay } from "../flag/index.js";
import { runnerTokenCommand, type RunnerTokenDeps } from "./command.js";
import { tokenAnswer } from "./token-answer.js";

vi.mock("../flag/index.js", () => ({ readOverlay: vi.fn() }));
vi.mock("./token-answer.js", () => ({ tokenAnswer: vi.fn() }));

const TOKEN = ["made", "up", "token"].join("-");
const URL_OPTION = "https://issuer.test/token";
const ARGS = Object.freeze([
  "--token-url",
  URL_OPTION,
  "--client-id",
  "lane",
  "--socket",
  "/tmp/caller",
  "--flags-root",
  "/srv/kore",
]);
const ENV = Object.freeze({ CREDENTIALS_DIRECTORY: "/run/credentials" });

function harness(overrides: Partial<RunnerTokenDeps> = {}) {
  let accept: ((connection: unknown) => void) | undefined;
  const server = {
    close: vi.fn(),
    off: vi.fn(),
    once: vi.fn(),
    listen: vi.fn((_path: string, ready: () => void) => ready()),
  };
  const remove = vi.fn(async () => {});
  const deps = {
    env: ENV,
    fs: { remove },
    fetch: vi.fn<typeof fetch>(),
    createServer: vi.fn((listener: (connection: unknown) => void) => {
      accept = listener;
      return server;
    }),
    chmod: vi.fn(async () => {}),
    write: vi.fn(),
    writeError: vi.fn(),
    ...overrides,
  } as unknown as RunnerTokenDeps;
  const call = async () => {
    const connection = { on: vi.fn(), end: vi.fn(), destroy: vi.fn() };
    accept?.(connection);
    await vi.waitFor(() => expect(connection.end).toHaveBeenCalled());
    return connection;
  };
  return { deps, server, call, remove };
}

const flag = (on: boolean) =>
  vi.mocked(readOverlay).mockResolvedValue({
    features: { "runner-access-token": on },
  } as unknown as Awaited<ReturnType<typeof readOverlay>>);

beforeEach(() => {
  vi.clearAllMocks();
  flag(true);
});

describe("runnerTokenCommand", () => {
  it("does nothing when the flag is off", async () => {
    flag(false);
    const { deps } = harness();

    expect(await runnerTokenCommand(ARGS, deps)).toBe(0);

    expect(readOverlay).toHaveBeenCalledWith(deps.fs, "/srv/kore", "local");
    expect(deps.createServer).not.toHaveBeenCalled();
    expect(tokenAnswer).not.toHaveBeenCalled();
    expect(deps.write).toHaveBeenCalledWith(
      "The flag runner-access-token is off, so this program does nothing. It turns on in the local overlay under --flags-root, after owner-main approves the access.\n",
    );
  });

  it("answers each caller with the access token and writes no value to a log", async () => {
    vi.mocked(tokenAnswer).mockResolvedValue({
      accessToken: TOKEN,
      expiresIn: 300,
    });
    const { deps, server, call } = harness();

    expect(await runnerTokenCommand(ARGS, deps)).toBe(0);
    const connection = await call();

    expect(server.listen).toHaveBeenCalledWith(
      "/tmp/caller",
      expect.any(Function),
    );
    expect(deps.chmod).toHaveBeenCalledWith("/tmp/caller", 0o660);
    expect(connection.end).toHaveBeenCalledWith(
      `{"accessToken":"${TOKEN}","expiresIn":300}\n`,
    );
    expect(tokenAnswer).toHaveBeenCalledWith(
      { readFile: expect.any(Function), fetch: deps.fetch },
      { tokenUrl: URL_OPTION, clientId: "lane" },
      "/run/credentials",
    );
    expect(vi.mocked(deps.write).mock.calls).toEqual([
      ["Ready to answer callers.\n"],
    ]);
    expect(deps.writeError).not.toHaveBeenCalled();
    expect(deps.env).toEqual({ CREDENTIALS_DIRECTORY: "/run/credentials" });
  });

  it("starts over a leftover socket file and answers a caller", async () => {
    vi.mocked(tokenAnswer).mockResolvedValue({ error: "No token." });
    let leftover = true;
    const { deps, server, call, remove } = harness();
    vi.mocked(remove).mockImplementation(async () => {
      leftover = false;
    });
    server.listen.mockImplementation((_path, ready) => {
      if (!leftover) {
        ready();
      }
    });

    expect(await runnerTokenCommand(ARGS, deps)).toBe(0);

    expect(remove).toHaveBeenCalledWith("/tmp/caller");
    expect((await call()).end).toHaveBeenCalled();
  });

  it("logs why a caller got no token", async () => {
    vi.mocked(tokenAnswer).mockResolvedValue({ error: "No token." });
    const { deps, call } = harness();

    await runnerTokenCommand(ARGS, deps);
    const connection = await call();

    expect(connection.end).toHaveBeenCalledWith('{"error":"No token."}\n');
    expect(deps.writeError).toHaveBeenCalledWith("No token.\n");
  });
});

describe("runnerTokenCommand after a flag change", () => {
  it.each([
    [
      "the flag is turned off",
      () => flag(false),
      "The flag runner-access-token is off, so this program gives no token. Turn it on in the local overlay under --flags-root after owner-main approves the access, then ask again.",
    ],
    [
      "the flag cannot be read",
      () => vi.mocked(readOverlay).mockRejectedValue(new Error("Fix it.")),
      "The flag runner-access-token was not read: Fix it.",
    ],
  ])("gives a caller no token when %s", async (_name, change, error) => {
    const { deps, call } = harness();
    await runnerTokenCommand(ARGS, deps);

    change();
    const connection = await call();

    expect(connection.end).toHaveBeenCalledWith(
      `${JSON.stringify({ error })}\n`,
    );
    expect(deps.writeError).toHaveBeenCalledWith(`${error}\n`);
    expect(tokenAnswer).not.toHaveBeenCalled();
  });
});

describe("runnerTokenCommand refusals", () => {
  it.each([
    ["an unknown option", [...ARGS, "--secret", "x"]],
    ["a missing option", ARGS.slice(2)],
  ])("refuses %s", async (_name, args) => {
    const { deps } = harness();

    expect(await runnerTokenCommand(args, deps)).toBe(2);
    expect(deps.writeError).toHaveBeenCalledWith(
      "Usage: runner-token --token-url <https url> --client-id <id> --socket <path> --flags-root <checkout>\n",
    );
  });

  it("refuses to start when the flag cannot be read", async () => {
    vi.mocked(readOverlay).mockRejectedValue(new Error("Fix the overlay."));
    const { deps } = harness();

    expect(await runnerTokenCommand(ARGS, deps)).toBe(1);
    expect(deps.createServer).not.toHaveBeenCalled();
    expect(deps.writeError).toHaveBeenCalledWith(
      "The flag runner-access-token was not read: Fix the overlay.\n",
    );
  });

  it("refuses to start outside its systemd unit", async () => {
    const { deps } = harness({ env: {} });

    expect(await runnerTokenCommand(ARGS, deps)).toBe(1);
    expect(deps.writeError).toHaveBeenCalledWith(
      "CREDENTIALS_DIRECTORY is not set. Start this program from its systemd unit, which loads the credential.\n",
    );
  });

  it("refuses to send the secret to a token URL without TLS", async () => {
    const { deps } = harness();
    const args = ARGS.map((a) => (a === URL_OPTION ? "http://issuer.test" : a));

    expect(await runnerTokenCommand(args, deps)).toBe(1);
    expect(deps.createServer).not.toHaveBeenCalled();
    expect(deps.writeError).toHaveBeenCalledWith(
      "--token-url does not start with https://. Give the https token endpoint of the realm.\n",
    );
  });

  it("stops listening when it cannot limit who connects", async () => {
    const chmod = vi.fn(async () => Promise.reject(new Error("EPERM")));
    const { deps, server } = harness({ chmod });

    expect(await runnerTokenCommand(ARGS, deps)).toBe(1);

    expect(server.close).toHaveBeenCalled();
    expect(deps.write).not.toHaveBeenCalled();
  });

  it("does not swallow a server error that comes after the start", async () => {
    const { deps, server } = harness();

    await runnerTokenCommand(ARGS, deps);

    const [event, whileStarting] = server.once.mock.calls[0]!;
    expect(event).toBe("error");
    expect(server.off).toHaveBeenCalledWith("error", whileStarting);
  });

  it("says why it cannot listen", async () => {
    const { deps, server } = harness();
    server.listen.mockImplementation(() => {});
    server.once.mockImplementation((_event, fail) =>
      fail(new Error("EADDRINUSE")),
    );

    expect(await runnerTokenCommand(ARGS, deps)).toBe(1);
    expect(deps.writeError).toHaveBeenCalledWith(
      "Cannot listen for callers: EADDRINUSE. Fix the directory of --socket, then restart the unit.\n",
    );
  });
});
