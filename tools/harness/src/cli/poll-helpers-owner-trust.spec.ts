import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import { parseHarnessConfig } from "../flow/index.js";
import { pollSignals } from "../ledger/index.js";
import { markerAuthorsOn } from "../marker-author/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { pollOutcomeSignals } from "./poll-helpers.js";

vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  parseHarnessConfig: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  pollSignals: vi.fn(),
}));
vi.mock("../marker-author/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../marker-author/index.js")>()),
  markerAuthorsOn: vi.fn(),
}));

type Parsed = ReturnType<typeof parseHarnessConfig>;
const config = (value: object) => value as unknown as Parsed;
const OWNER = "junners";
const REPO = "corekraft/kore";
const user = (login: string, type: string) => ({ user: { login, type } });

const context = () =>
  contextWith({
    root: () => Promise.resolve("/repo"),
    fs: {
      exists: vi.fn(() => Promise.resolve(true)),
      readFile: vi.fn(() => Promise.resolve("{}")),
    },
  });

async function keepOfPoll() {
  await pollOutcomeSignals(context(), fakeLedger().ledger, REPO);
  return vi.mocked(pollSignals).mock.calls.at(-1)?.[0]?.keep;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseHarnessConfig).mockReturnValue(config({ ownerLogin: OWNER }));
  vi.mocked(pollSignals).mockResolvedValue({
    ok: true,
    recorded: 0,
    events: [],
  });
});

describe("pollOutcomeSignals: the comment filter that the signals read with", () => {
  it("keeps every comment while the flag is off, and only the owner's and the known bots' while it is on", async () => {
    const rows = [
      user("someone", ""),
      user(OWNER, "User"),
      user("kore-writer[bot]", "Bot"),
    ];
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    expect((await keepOfPoll())?.(rows, "the comments")).toEqual(rows);

    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    expect((await keepOfPoll())?.(rows, "the comments")).toEqual([
      rows[1],
      rows[2],
    ]);
  });

  it("refuses, naming the read and the fix, while the flag is on and a comment has no type", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);

    expect(
      (await keepOfPoll())?.([{ user: { login: OWNER } }], "the comments"),
    ).toEqual(
      expect.stringContaining(
        "check that each comment has a user with login and type",
      ),
    );
  });

  it("refuses the poll, naming the fix, when the repo root cannot be found", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    const noRoot = contextWith({
      root: () => Promise.reject(new CommandError("no root")),
    });

    expect(await pollOutcomeSignals(noRoot, fakeLedger().ledger, REPO)).toEqual(
      {
        ok: false,
        field: "config",
        message: expect.stringMatching(/no root.*CLAUDE_PROJECT_DIR/),
      },
    );
    expect(pollSignals).not.toHaveBeenCalled();
  });
});

describe("pollOutcomeSignals: a refusal before any signal is read", () => {
  it("refuses the poll when the repo root cannot be found, with the flag off too", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    const noRoot = contextWith({
      root: () => Promise.reject(new CommandError("no root")),
    });

    expect(await pollOutcomeSignals(noRoot, fakeLedger().ledger, REPO)).toEqual(
      {
        ok: false,
        field: "config",
        message: expect.stringMatching(/no root.*CLAUDE_PROJECT_DIR/),
      },
    );
    expect(pollSignals).not.toHaveBeenCalled();
  });
});

describe("pollOutcomeSignals: a refusal before any signal is read", () => {
  it("refuses the poll when the repo root cannot be found, with the flag off too", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    const noRoot = contextWith({
      root: () => Promise.reject(new CommandError("no root")),
    });

    expect(await pollOutcomeSignals(noRoot, fakeLedger().ledger, REPO)).toEqual(
      {
        ok: false,
        field: "config",
        message: expect.stringContaining("CLAUDE_PROJECT_DIR"),
      },
    );
    expect(pollSignals).not.toHaveBeenCalled();
  });

  it("refuses the poll, with the cause and the fix, when the local overlay cannot be read", async () => {
    vi.mocked(markerAuthorsOn).mockRejectedValue(
      new FlagError(
        "Cannot read environments.json; fix its permissions, then rerun.",
      ),
    );

    expect(
      await pollOutcomeSignals(context(), fakeLedger().ledger, REPO),
    ).toEqual({
      ok: false,
      field: "config",
      message: expect.stringMatching(
        /local overlay.*Cannot read environments\.json.*fix its permissions, then rerun/,
      ),
    });
  });

  it("reads no signal and writes no outcome record when the local overlay cannot be read, so no cursor moves", async () => {
    vi.mocked(markerAuthorsOn).mockRejectedValue(
      new FlagError(
        "Cannot read environments.json; fix its permissions, then rerun.",
      ),
    );
    const { ledger, write } = fakeLedger();

    await pollOutcomeSignals(context(), ledger, REPO);

    expect(pollSignals).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses the poll while the flag is on and no ownerLogin is set, before any signal is read", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(parseHarnessConfig).mockReturnValue(config({}));

    expect(
      await pollOutcomeSignals(context(), fakeLedger().ledger, REPO),
    ).toMatchObject({
      ok: false,
      field: "config",
      message: expect.stringContaining("ownerLogin"),
    });
    expect(pollSignals).not.toHaveBeenCalled();
  });
});
