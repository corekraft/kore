import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HARNESS_CONFIG, parseHarnessConfig } from "../flow/index.js";
import { pollSignals } from "../ledger/index.js";
import { markerAuthorsOn } from "../marker-author/index.js";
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

const OWNER = "junners";
const REPO = "corekraft/kore";
const CONFIG = join("/repo", HARNESS_CONFIG);
const user = (login: string, type: string) => ({ user: { login, type } });

function contextWithConfig() {
  const files: Record<string, string> = { [CONFIG]: "{}" };
  return contextWith({
    root: () => Promise.resolve("/repo"),
    fs: {
      exists: vi.fn((path: string) => Promise.resolve(path in files)),
      readFile: vi.fn((path: string) => Promise.resolve(files[path] ?? "")),
    },
  });
}

async function keepOfPoll() {
  await pollOutcomeSignals(contextWithConfig(), fakeLedger().ledger, REPO);
  return vi.mocked(pollSignals).mock.calls.at(-1)?.[0]?.keep;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseHarnessConfig).mockReturnValue({
    ownerLogin: OWNER,
  } as unknown as ReturnType<typeof parseHarnessConfig>);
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

  it("refuses, naming the read and the missing field, while the flag is on and a comment has no type", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);

    expect(
      (await keepOfPoll())?.([{ user: { login: OWNER } }], "the comments"),
    ).toBe(
      "gh api read the comments, but the comments carry no type field, so no comment's author can be checked. Check gh auth status, then rerun.",
    );
  });

  it("refuses the poll while the flag is on and no ownerLogin is set, before any signal is read", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(parseHarnessConfig).mockReturnValue(
      {} as unknown as ReturnType<typeof parseHarnessConfig>,
    );

    expect(
      await pollOutcomeSignals(contextWithConfig(), fakeLedger().ledger, REPO),
    ).toMatchObject({
      ok: false,
      field: "config",
      message: expect.stringContaining("ownerLogin"),
    });
    expect(pollSignals).not.toHaveBeenCalled();
  });
});
