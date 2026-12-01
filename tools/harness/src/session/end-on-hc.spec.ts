import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTerminals,
  terminalError,
  type TerminalError,
} from "../terminal/index.js";
import { endOnHc } from "./end-on-hc.js";
import type { SessionRegistry } from "./registry.js";

vi.mock("./backend.js", () => ({
  hcMessage: vi.fn((error: TerminalError) => error.error.message),
}));
vi.mock("./hc-ledger.js", () => ({ recordTerminalEvent: vi.fn() }));

const ROOT = "/repo";
const NAME = "pr42-reviewer";

let terminals: FakeTerminals;
let registry: { read: ReturnType<typeof vi.fn> };
let stderr: ReturnType<typeof vi.fn<(text: string) => void>>;

/** Starts a live terminal in `fake`, under `parent` when given, and returns its id. */
async function start(fake: FakeTerminals, parent?: string): Promise<string> {
  const started = await fake.run({
    argv: ["claude"],
    cwd: ROOT,
    ...(parent === undefined ? {} : { parent }),
  });
  if ("error" in started) {
    throw new Error(started.error.message);
  }
  return started.id;
}

/** Ends the session's terminal from this spec's fake, registry and stderr. */
const end = () =>
  endOnHc(
    terminals,
    registry as unknown as Pick<SessionRegistry, "read">,
    NAME,
    stderr,
  );

beforeEach(async () => {
  vi.resetAllMocks();
  // The caller's own terminal is t1, so the session's terminal t2 is started as its child.
  terminals = new FakeTerminals({ self: "t1" });
  await start(terminals);
  registry = { read: vi.fn() };
  stderr = vi.fn<(text: string) => void>();
});

describe("endOnHc ends a session's terminal, started as a child of this terminal", () => {
  it("kills the terminal, then removes it, reading the record by name", async () => {
    const id = await start(terminals, "t1");
    registry.read.mockResolvedValue({ name: NAME, terminal: id });
    const kill = vi.spyOn(terminals, "kill");
    const remove = vi.spyOn(terminals, "remove");

    expect(await end()).toBeUndefined();

    expect(registry.read).toHaveBeenCalledWith(NAME);
    expect(kill).toHaveBeenCalledExactlyOnceWith(id);
    expect(remove).toHaveBeenCalledExactlyOnceWith(id);
    expect(Math.min(...kill.mock.invocationCallOrder)).toBeLessThan(
      Math.min(...remove.mock.invocationCallOrder),
    );
    expect(await terminals.get(id)).toHaveProperty("error.kind", "not-found");
    expect(stderr).not.toHaveBeenCalled();
  });

  it("removes a finished terminal without killing it, since hc has nothing to kill", async () => {
    const id = await start(terminals, "t1");
    terminals.finish(id, 0);
    registry.read.mockResolvedValue({ name: NAME, terminal: id });
    const kill = vi.spyOn(terminals, "kill");

    expect(await end()).toBeUndefined();

    expect(kill).not.toHaveBeenCalled();
    expect(await terminals.get(id)).toHaveProperty("error.kind", "not-found");
  });

  it("counts a missing session record as done, with no terminal touched", async () => {
    registry.read.mockResolvedValue(undefined);
    const kill = vi.spyOn(terminals, "kill");
    const remove = vi.spyOn(terminals, "remove");

    expect(await end()).toBeUndefined();

    expect(kill).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("counts a record with no terminal as done, with nothing to end", async () => {
    registry.read.mockResolvedValue({ name: NAME });
    const remove = vi.spyOn(terminals, "remove");

    expect(await end()).toBeUndefined();

    expect(remove).not.toHaveBeenCalled();
  });

  it("counts a terminal hc no longer has as done", async () => {
    registry.read.mockResolvedValue({ name: NAME, terminal: "t9" });
    const kill = vi.spyOn(terminals, "kill");

    expect(await end()).toBeUndefined();

    expect(kill).not.toHaveBeenCalled();
  });

  it("counts not-found from kill and from remove as done", async () => {
    const id = await start(terminals, "t1");
    registry.read.mockResolvedValue({ name: NAME, terminal: id });
    vi.spyOn(terminals, "kill").mockResolvedValue(
      terminalError("not-found", `no terminal ${id}`),
    );
    vi.spyOn(terminals, "remove").mockResolvedValue(
      terminalError("not-found", `no terminal ${id}`),
    );

    expect(await end()).toBeUndefined();
  });
});

describe("endOnHc refuses what hc fails with for any reason but not-found", () => {
  it("refuses a kill that fails for any reason but not-found, and removes nothing", async () => {
    const id = await start(terminals, "t1");
    registry.read.mockResolvedValue({ name: NAME, terminal: id });
    const remove = vi.spyOn(terminals, "remove");
    vi.spyOn(terminals, "kill").mockResolvedValue(
      terminalError("unavailable", "hc is down"),
    );

    expect(await end()).toEqual({
      error: `The terminal for ${NAME} was not ended: hc is down`,
    });
    expect(remove).not.toHaveBeenCalled();
  });

  it("refuses a remove that fails for any reason but not-found, with the session's name", async () => {
    const id = await start(terminals, "t1");
    terminals.finish(id, 0);
    registry.read.mockResolvedValue({ name: NAME, terminal: id });
    vi.spyOn(terminals, "remove").mockResolvedValue(
      terminalError("unavailable", "hc is down"),
    );

    expect(await end()).toEqual({
      error: `The terminal for ${NAME} was not ended: hc is down`,
    });
  });
});

describe("endOnHc leaves a terminal alone unless this terminal spawned it", () => {
  it("a terminal whose parent is another terminal is neither killed nor removed", async () => {
    const other = await start(terminals);
    const child = await start(terminals, other);
    registry.read.mockResolvedValue({ name: NAME, terminal: child });
    const kill = vi.spyOn(terminals, "kill");
    const remove = vi.spyOn(terminals, "remove");

    expect(await end()).toBeUndefined();

    expect(kill).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(await terminals.get(child)).toHaveProperty("state", "live");
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(NAME),
    );
  });

  it("a terminal with no parent is left alone, since it is not this terminal's child", async () => {
    const top = await start(terminals);
    registry.read.mockResolvedValue({ name: NAME, terminal: top });
    const remove = vi.spyOn(terminals, "remove");

    expect(await end()).toBeUndefined();

    expect(remove).not.toHaveBeenCalled();
    expect(await terminals.get(top)).toHaveProperty("state", "live");
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(NAME),
    );
  });

  it("leaves a terminal alone when this process has no terminal, even one with no parent", async () => {
    const outside = new FakeTerminals();
    const id = await start(outside);
    terminals = outside;
    registry.read.mockResolvedValue({ name: NAME, terminal: id });
    const kill = vi.spyOn(outside, "kill");
    const remove = vi.spyOn(outside, "remove");

    expect(await end()).toBeUndefined();

    expect(kill).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(await outside.get(id)).toHaveProperty("state", "live");
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(NAME),
    );
  });

  it("a terminal hc no longer has stays done, with no stderr line", async () => {
    registry.read.mockResolvedValue({ name: NAME, terminal: "t9" });

    expect(await end()).toBeUndefined();

    expect(stderr).not.toHaveBeenCalled();
  });
});
