import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError, type CliDeps } from "../runtime/index.js";
import {
  recordsOfTerminal,
  sessionNameError,
  SessionRegistry,
  type SessionRecord,
} from "../session/index.js";
import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import {
  hcTerminalId,
  sessionIdentity,
  sessionLookupFailure,
  sessionNotice,
} from "./guard-identity.js";

const openRegistry = vi.hoisted(() => vi.fn());

vi.mock("../session/index.js", () => ({
  SessionRegistry: { open: openRegistry },
  recordsOfTerminal: vi.fn(),
  sessionNameError: vi.fn(),
}));

const asCliDeps = (parts: object) => parts as CliDeps;
const asRegistry = (parts: object) => parts as SessionRegistry;
const asTerminals = (parts: object) => parts as Terminals;

const RECORD: SessionRecord = {
  name: "hc-writer",
  paneId: "",
  backend: "hc",
  terminal: "t7",
  idea: "#1776",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
};
const NO_IDEA: SessionRecord = {
  name: "hc-writer",
  paneId: "",
  backend: "hc",
  terminal: "t7",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: "2026-01-02T03:04:05.000Z",
};
const UNREADABLE = {
  file: "/main/.kore/state/sessions/hc-writer.json",
  reason:
    "is not a valid session record; delete it and spawn the session again.",
  terminal: "t7",
};
const named = (name: string): Terminal => ({
  id: "t7",
  name,
  state: "live",
  labels: {},
  cwd: "/work/tree",
});
const UNAVAILABLE: TerminalError = {
  error: { kind: "unavailable", message: "hc is not installed" },
};
const NOT_FOUND: TerminalError = {
  error: { kind: "not-found", message: "no terminal t7" },
};

const get = vi.fn<Terminals["get"]>();
const terminals = () => asTerminals({ get });
const hcDeps = (env: Record<string, string> = { HC_TERMINAL_ID: "t7" }) =>
  asCliDeps({ env });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(openRegistry).mockResolvedValue(asRegistry({}));
  vi.mocked(recordsOfTerminal).mockResolvedValue({
    record: RECORD,
    unreadable: [],
  });
  get.mockResolvedValue(named("hc-writer"));
});

describe("hcTerminalId", () => {
  it("reads HC_TERMINAL_ID from the environment, and names none when it is unset or empty", () => {
    expect(hcTerminalId(asCliDeps({ env: { HC_TERMINAL_ID: "t7" } }))).toBe(
      "t7",
    );
    expect(hcTerminalId(asCliDeps({ env: {} }))).toBeUndefined();
    expect(
      hcTerminalId(asCliDeps({ env: { HC_TERMINAL_ID: "" } })),
    ).toBeUndefined();
  });
});

describe("sessionIdentity outside an hc terminal", () => {
  it("names no identity, and reads no record or terminal", async () => {
    expect(
      await sessionIdentity(asCliDeps({ env: {} }), terminals()),
    ).toBeUndefined();
    expect(openRegistry).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });
});

describe("sessionIdentity in an hc terminal", () => {
  it("names the record's session, role and idea, checked, when hc names the terminal as the record does", async () => {
    expect(await sessionIdentity(hcDeps(), terminals())).toEqual({
      name: "hc-writer",
      role: "writer",
      idea: "#1776",
      checked: true,
    });
    expect(get).toHaveBeenCalledWith("t7");
  });

  it("reads only the record hc's name points to, never every record", async () => {
    await sessionIdentity(hcDeps(), terminals());

    expect(vi.mocked(recordsOfTerminal).mock.calls).toEqual([
      [expect.anything(), "t7", "hc-writer"],
    ]);
  });

  it("searches every record when hc is unreachable, as it has no name to read by", async () => {
    get.mockResolvedValue(UNAVAILABLE);

    await sessionIdentity(hcDeps(), terminals());

    expect(vi.mocked(recordsOfTerminal).mock.calls).toEqual([
      [expect.anything(), "t7", undefined],
    ]);
  });

  it("keeps the record's role, unchecked, when hc is unreachable", async () => {
    get.mockResolvedValue(UNAVAILABLE);

    expect(await sessionIdentity(hcDeps(), terminals())).toEqual({
      name: "hc-writer",
      role: "writer",
      idea: "#1776",
      checked: false,
    });
  });

  it("omits the idea when the record names none", async () => {
    vi.mocked(recordsOfTerminal).mockResolvedValue({
      record: NO_IDEA,
      unreadable: [],
    });

    expect(await sessionIdentity(hcDeps(), terminals())).toStrictEqual({
      name: "hc-writer",
      role: "writer",
      checked: true,
    });
  });
});

describe("sessionIdentity when hc and the records do not agree on a session", () => {
  it("names no identity, and reads no record, when hc says the terminal does not exist", async () => {
    get.mockResolvedValue(NOT_FOUND);

    expect(await sessionIdentity(hcDeps(), terminals())).toBeUndefined();
    expect(recordsOfTerminal).not.toHaveBeenCalled();
  });

  it("names no identity, and reads no record, when hc gives the terminal no name", async () => {
    get.mockResolvedValue({
      id: "t7",
      state: "live",
      labels: {},
      cwd: "/work/tree",
    });

    expect(await sessionIdentity(hcDeps(), terminals())).toBeUndefined();
    expect(recordsOfTerminal).not.toHaveBeenCalled();
  });

  it("names no identity, and reads no record, when hc's name is not a session name", async () => {
    get.mockResolvedValue(named("../other/hc-writer"));
    vi.mocked(sessionNameError).mockReturnValue("not a session name");

    expect(await sessionIdentity(hcDeps(), terminals())).toBeUndefined();
    expect(sessionNameError).toHaveBeenCalledWith("../other/hc-writer");
    expect(recordsOfTerminal).not.toHaveBeenCalled();
  });

  it("names no identity when hc names the terminal for another session", async () => {
    get.mockResolvedValue(named("other-writer"));

    expect(await sessionIdentity(hcDeps(), terminals())).toBeUndefined();
  });

  it("names no identity, and searches no further, when hc's name has no record for the terminal", async () => {
    vi.mocked(recordsOfTerminal).mockResolvedValue({
      record: undefined,
      unreadable: [],
    });

    expect(await sessionIdentity(hcDeps(), terminals())).toBeUndefined();
    expect(recordsOfTerminal).toHaveBeenCalledTimes(1);
  });
});

describe("sessionIdentity over one run's records", () => {
  it("names no identity when the main checkout cannot be found", async () => {
    vi.mocked(openRegistry).mockRejectedValue(
      new CommandError(
        "Cannot find the main checkout to keep session state in.",
      ),
    );

    expect(await sessionIdentity(hcDeps(), terminals())).toBeUndefined();
  });

  it("rethrows an error it does not expect", async () => {
    vi.mocked(openRegistry).mockRejectedValue(new Error("disk on fire"));

    await expect(sessionIdentity(hcDeps(), terminals())).rejects.toThrow(
      "disk on fire",
    );
  });

  it("reads the record once per run, so a guard and a recording hook share one lookup", async () => {
    const deps = hcDeps();
    await sessionIdentity(deps, terminals());
    await sessionIdentity(deps, terminals());

    expect(openRegistry).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe("sessionLookupFailure: the lookup of this call's session that failed", () => {
  it("names no failure outside an hc terminal", async () => {
    expect(
      await sessionLookupFailure(asCliDeps({ env: {} }), terminals()),
    ).toBeUndefined();
    expect(get).not.toHaveBeenCalled();
  });

  it("names no failure when the terminal's record reads", async () => {
    expect(await sessionLookupFailure(hcDeps(), terminals())).toBeUndefined();
  });

  it("names no failure when hc is unreachable and the record reads", async () => {
    get.mockResolvedValue(UNAVAILABLE);

    expect(await sessionLookupFailure(hcDeps(), terminals())).toBeUndefined();
  });

  it("names no failure when the terminal has no session record", async () => {
    vi.mocked(recordsOfTerminal).mockResolvedValue({
      record: undefined,
      unreadable: [],
    });

    expect(await sessionLookupFailure(hcDeps(), terminals())).toBeUndefined();
  });

  it("names no failure when hc's name is not a session name", async () => {
    get.mockResolvedValue(named("../other/hc-writer"));
    vi.mocked(sessionNameError).mockReturnValue("not a session name");

    expect(await sessionLookupFailure(hcDeps(), terminals())).toBeUndefined();
  });

  it("names the failed lookup when hc answers with an error other than unavailable", async () => {
    get.mockResolvedValue(NOT_FOUND);

    expect(await sessionLookupFailure(hcDeps(), terminals())).toBe(
      "hc could not name terminal t7: no terminal t7",
    );
  });

  it("names the failed lookup when the main checkout cannot be found", async () => {
    vi.mocked(openRegistry).mockRejectedValue(
      new CommandError(
        "Cannot find the main checkout to keep session state in.",
      ),
    );

    expect(await sessionLookupFailure(hcDeps(), terminals())).toBe(
      "the session registry could not be read: Cannot find the main checkout to keep session state in.",
    );
  });

  it("names the failed lookup when the terminal's record cannot be read", async () => {
    vi.mocked(recordsOfTerminal).mockResolvedValue({
      record: undefined,
      unreadable: [UNREADABLE],
    });

    expect(await sessionLookupFailure(hcDeps(), terminals())).toBe(
      "The session record /main/.kore/state/sessions/hc-writer.json for hc terminal t7 cannot be read (is not a valid session record; delete it and spawn the session again.)",
    );
  });
});

describe("sessionNotice: the terminal's own record cannot be read", () => {
  it("names the unreadable file and the fix, and no identity, when it is the terminal's own record", async () => {
    vi.mocked(recordsOfTerminal).mockResolvedValue({
      record: undefined,
      unreadable: [UNREADABLE],
    });

    expect(await sessionIdentity(hcDeps(), terminals())).toBeUndefined();
    expect(await sessionNotice(hcDeps(), terminals())).toBe(
      "[guard] The session record /main/.kore/state/sessions/hc-writer.json for hc terminal t7 cannot be read (is not a valid session record; delete it and spawn the session again.), so the guard keeps the role from the call's payload, or applies the reader role's rules when the payload names none. Fix it: remove that file, or spawn the session again with `harness session spawn`.",
    );
  });

  it("names no notice when no unreadable file names the terminal", async () => {
    vi.mocked(recordsOfTerminal).mockResolvedValue({
      record: undefined,
      unreadable: [],
    });

    expect(await sessionNotice(hcDeps(), terminals())).toBeUndefined();
  });

  it("names no notice when the terminal's record reads", async () => {
    expect(await sessionNotice(hcDeps(), terminals())).toBeUndefined();
  });

  it("names no notice outside an hc terminal", async () => {
    expect(
      await sessionNotice(asCliDeps({ env: {} }), terminals()),
    ).toBeUndefined();
  });
});
