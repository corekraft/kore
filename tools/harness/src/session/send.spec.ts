import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./stuck-start-flag.js", () => ({
  sessionStuckStartFreesFor: vi.fn(async () => false),
}));
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { fail } from "./output.js";
import { SessionRegistry, type SessionRecord } from "./registry.js";
import { send } from "./send.js";
import { sendHcCommand } from "./send-hc.js";
import { isSessionClosed } from "./session-closed.js";
import { sessionStuckStartFreesFor } from "./stuck-start-flag.js";

vi.mock("./send-hc.js", () => ({ sendHcCommand: vi.fn() }));
vi.mock("./session-closed.js", () => ({ isSessionClosed: vi.fn() }));
const open = vi.hoisted(() => vi.fn());
vi.mock("./registry.js", () => ({ SessionRegistry: { open } }));
vi.mock("./output.js", async (original) => ({
  ...(await original<typeof import("./output.js")>()),
  fail: vi.fn(),
}));

const deps = {
  env: {},
  stdout: vi.fn(),
  stderr: vi.fn(),
  clock: { now: () => new Date("2026-11-15T12:00:00.000Z") },
} as unknown as CliDeps;
const ctx = (
  operand: string | undefined,
  message: string | undefined,
): CommandContext => ({
  json: false,
  deps,
  operand,
  options: message === undefined ? {} : { message },
});

const HC_RECORD = {
  version: 1,
  backend: "hc",
  name: "child-reader",
  paneId: "",
  terminal: "t3",
  model: "claude-sonnet-5-5",
  role: "reader",
  effort: "high",
  createdAt: "2026-11-15T11:00:00.000Z",
} as SessionRecord;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fail).mockImplementation((_d, _j, code) => code);
  vi.mocked(sendHcCommand).mockResolvedValue(0);
  vi.mocked(isSessionClosed).mockResolvedValue(false);
  open.mockResolvedValue({
    read: vi.fn().mockResolvedValue(HC_RECORD),
  } as unknown as SessionRegistry);
});

describe("session send to an hc session", () => {
  it("hands an hc record to sendHcCommand, with the trimmed message", async () => {
    const code = await send(ctx("child-reader", "  Check the cache rule  "));

    expect(code).toBe(0);
    expect(sendHcCommand).toHaveBeenCalledExactlyOnceWith(
      ctx("child-reader", "  Check the cache rule  "),
      expect.anything(),
      HC_RECORD,
      "Check the cache rule",
    );
  });

  it("refuses a message that spans lines, before it opens the registry", async () => {
    const code = await send(ctx("child-reader", "one\ntwo"));

    expect(code).toBe(2);
    expect(open).not.toHaveBeenCalled();
    expect(sendHcCommand).not.toHaveBeenCalled();
  });

  it("refuses a closed session, and sends nothing", async () => {
    open.mockResolvedValue({
      read: vi
        .fn()
        .mockResolvedValue({ ...HC_RECORD, closedAt: "2026-11-15T11:30:00Z" }),
    } as unknown as SessionRegistry);
    vi.mocked(isSessionClosed).mockResolvedValue(true);

    const code = await send(ctx("child-reader", "Check it"));

    expect(code).toBe(1);
    expect(sendHcCommand).not.toHaveBeenCalled();
  });

  it("reports a session whose hc terminal finished as closed, and sends nothing", async () => {
    vi.mocked(isSessionClosed).mockResolvedValue(true);

    const code = await send(ctx("child-reader", "Check it"));

    expect(isSessionClosed).toHaveBeenCalledExactlyOnceWith(
      HC_RECORD,
      expect.anything(),
      deps.clock,
      false,
    );
    expect(code).toBe(1);
    expect(fail).toHaveBeenCalledWith(
      deps,
      false,
      1,
      expect.stringContaining("Session child-reader is closed"),
    );
    expect(sendHcCommand).not.toHaveBeenCalled();
  });

  it("refuses a record with no terminal id, saying its name is free to spawn again", async () => {
    open.mockResolvedValue({
      read: vi.fn().mockResolvedValue({ ...HC_RECORD, terminal: undefined }),
    } as unknown as SessionRegistry);
    // The flag is on here, so the refusal names the free name.
    vi.mocked(sessionStuckStartFreesFor).mockResolvedValueOnce(true);
    // The real isSessionClosed reads a non-starting hc record with no terminal id as closed.
    vi.mocked(isSessionClosed).mockResolvedValue(true);

    const code = await send(ctx("child-reader", "Check it"));

    expect(code).toBe(1);
    expect(fail).toHaveBeenCalledWith(
      deps,
      false,
      1,
      expect.stringContaining("On hc its name is free to spawn again."),
    );
    expect(sendHcCommand).not.toHaveBeenCalled();
  });
});

describe("session send to a closed hc record with no terminal id", () => {
  it("refuses it as closed, and sends nothing", async () => {
    const closed = {
      ...HC_RECORD,
      terminal: undefined,
      closedAt: "2026-11-15T11:30:00Z",
    };
    open.mockResolvedValue({
      read: vi.fn().mockResolvedValue(closed),
    } as unknown as SessionRegistry);
    vi.mocked(isSessionClosed).mockResolvedValue(true);

    const code = await send(ctx("child-reader", "Check it"));

    expect(code).toBe(1);
    expect(fail).toHaveBeenCalledWith(
      deps,
      false,
      1,
      expect.stringContaining("Session child-reader is closed"),
    );
    expect(sendHcCommand).not.toHaveBeenCalled();
  });
});
