import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  defaultShare,
  type DefaultShare,
  type DefaultShareInput,
} from "../flow/index.js";
import {
  DEFAULT_DECISION,
  ghList,
  ghPages,
  overturnEvents,
} from "../ledger/index.js";
import { decisionSupersedesOn } from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";
import { repoOf } from "./decision-default-reads.js";
import {
  defaultShareLines,
  readDefaultShare,
} from "./flow-ladder-default-share.js";

// Each read is one unit: the modules it depends on are stubbed, and their answers are the cases' inputs.
vi.mock("../flow/index.js", () => ({ defaultShare: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  DEFAULT_DECISION: { command: "decision default" },
  ghList: vi.fn(),
  ghPages: vi.fn(),
  overturnEvents: vi.fn(),
}));
vi.mock("../decision/index.js", () => ({ decisionSupersedesOn: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));
vi.mock("./decision-default-reads.js", () => ({ repoOf: vi.fn() }));

const RUNNER = { run: vi.fn() };
const ROOT = "/repo";

// The modules that read the file system are mocked, so no file is read. Each method throws, so a call that
// reached the file system would fail the test.
const untouched = (): never => {
  throw new Error("the default share reads no file: its modules are mocked");
};
const FS: FileSystem = {
  readFile: untouched,
  readLines: untouched,
  writeFile: untouched,
  createFile: untouched,
  appendFile: untouched,
  exists: untouched,
  readdir: untouched,
  remove: untouched,
  readlink: untouched,
  mtimeMs: untouched,
  isDirectory: untouched,
  readHead: untouched,
  readFrom: untouched,
  hasGlobMatch: untouched,
};
const CONTEXT = contextWith({
  runner: RUNNER,
  fs: FS,
  root: vi.fn(async () => ROOT),
});
const REPO = "corekraft/kore";
const OWNER = "junners";

/** A ledger whose list answers each kind from a table. */
function ledgerOf(events: Record<string, Record<string, unknown>[]>): {
  list: (query: { kind: string }) => Promise<unknown>;
} {
  return {
    list: async ({ kind }) => ({ events: events[kind] ?? [], skipped: [] }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(decisionSupersedesOn).mockResolvedValue(true);
  vi.mocked(repoOf).mockResolvedValue({ value: REPO });
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(openLedger).mockResolvedValue({
    ledger: ledgerOf({
      "decision.defaulted": [
        {
          number: 10,
          occurredAt: "2026-11-17T10:00:00Z",
        },
        {
          number: 11,
          wouldDefault: true,
          occurredAt: "2026-11-18T10:00:00Z",
        },
      ],
      "decision.overturned": [
        { number: 12, occurredAt: "2026-11-19T10:00:00Z" },
      ],
      "decision.superseded": [
        { number: 13, supersedes: 10, occurredAt: "2026-11-21T10:00:00Z" },
      ],
    }),
  } as never);
  vi.mocked(ghList).mockResolvedValue([
    { number: 10, closedAt: "2026-11-17T10:00:00Z" },
    { number: 13, closedAt: "2026-11-20T10:00:00Z" },
  ]);
  vi.mocked(ghPages).mockResolvedValue([{ id: 1 }]);
  vi.mocked(overturnEvents).mockReturnValue([
    {
      id: "github:advisor.overturned:7",
      source: "github",
      kind: "advisor.overturned",
      occurredAt: "2026-11-18T11:00:00Z",
      number: 10,
    },
  ]);
  vi.mocked(defaultShare).mockReturnValue(SHARE_STUB);
});

const SHARE_STUB: DefaultShare = {
  defaulted: 0,
  answered: 0,
  wouldDefault: 0,
  reverted: 0,
  defaultShare: null,
  weeks: [],
};

describe("readDefaultShare: the inputs the share is computed from", () => {
  it("passes each defaulted decision's owner reply through overturnEvents, and the closed decisions, overturns and supersessions to defaultShare", async () => {
    const read = await readDefaultShare(CONTEXT);

    expect(read).toEqual({ share: SHARE_STUB, supersedes: true });
    expect(ghPages).toHaveBeenCalledTimes(1);
    expect(ghPages).toHaveBeenCalledWith(
      RUNNER,
      "api issues/10/comments",
      "repos/corekraft/kore/issues/10/comments",
    );
    expect(overturnEvents).toHaveBeenCalledWith(
      10,
      [{ id: 1 }],
      OWNER,
      DEFAULT_DECISION,
    );
  });
});

describe("readDefaultShare: what defaultShare is handed", () => {
  it("passes the defaults, the audit would-defaults, the closed decisions, the overturns and the supersessions to defaultShare", async () => {
    await readDefaultShare(CONTEXT);

    expect(defaultShare).toHaveBeenCalledWith({
      defaulted: [{ number: 10, at: new Date("2026-11-17T10:00:00Z") }],
      wouldDefault: [{ number: 11, at: new Date("2026-11-18T10:00:00Z") }],
      closed: [
        { number: 10, closedAt: new Date("2026-11-17T10:00:00Z") },
        { number: 13, closedAt: new Date("2026-11-20T10:00:00Z") },
      ],
      overturns: [
        { number: 12, at: new Date("2026-11-19T10:00:00Z") },
        { number: 10, at: new Date("2026-11-18T11:00:00Z") },
      ],
      superseded: [{ number: 10, at: new Date("2026-11-21T10:00:00Z") }],
    } satisfies DefaultShareInput);
  });

  it("reads a decision.superseded as the earlier decision it replaces, named by its supersedes, not by the new brief", async () => {
    await readDefaultShare(CONTEXT);

    expect(defaultShare).toHaveBeenCalledWith(
      expect.objectContaining({
        superseded: [{ number: 10, at: new Date("2026-11-21T10:00:00Z") }],
      }),
    );
    expect(defaultShare).not.toHaveBeenCalledWith(
      expect.objectContaining({
        superseded: [{ number: 13, at: new Date("2026-11-21T10:00:00Z") }],
      }),
    );
  });

  it("lists only closed shape:decision issues", async () => {
    await readDefaultShare(CONTEXT);

    expect(ghList).toHaveBeenCalledWith(
      RUNNER,
      "issue list",
      expect.arrayContaining([
        "--repo",
        REPO,
        "--label",
        "shape:decision",
        "--state",
        "closed",
      ]),
    );
  });

  it("fails with the gh message, and computes no share, when the closed decisions cannot be listed", async () => {
    vi.mocked(ghList).mockResolvedValue("gh issue list failed: rate limited");

    const read = await readDefaultShare(CONTEXT);

    expect(read).toEqual({ error: "gh issue list failed: rate limited" });
    expect(defaultShare).not.toHaveBeenCalled();
  });

  it("fails with the ledger's message when the ledger cannot be opened", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "no ledger here" });

    const read = await readDefaultShare(CONTEXT);

    expect(read).toEqual({ error: "no ledger here" });
    expect(ghList).not.toHaveBeenCalled();
  });
});

describe("defaultShareLines: the text of the share", () => {
  it("prints that no default is recorded yet, rather than a share, while no week has one", () => {
    expect(defaultShareLines(SHARE_STUB, true)).toEqual([
      "Default share, from decision.defaulted by week of the default (an audit would-default counts apart); reverts are the owner's first reply after a default comment, a decision.overturned, or a decision.superseded that names the default's decision, by week of the default:",
      "  no default is recorded yet",
    ]);
  });

  it("prints the overall share, then each week's count, its share, its reverts and its audit would-defaults", () => {
    const share: DefaultShare = {
      defaulted: 1,
      answered: 2,
      wouldDefault: 1,
      reverted: 1,
      defaultShare: 1 / 3,
      weeks: [
        {
          week: "2026-11-16",
          defaulted: 1,
          answered: 1,
          wouldDefault: 1,
          reverted: 1,
          defaultShare: 0.5,
        },
        {
          week: "2026-11-23",
          defaulted: 0,
          answered: 1,
          wouldDefault: 0,
          reverted: 0,
          defaultShare: 0,
        },
      ],
    };

    expect(defaultShareLines(share, true)).toEqual([
      "Default share, from decision.defaulted by week of the default (an audit would-default counts apart); reverts are the owner's first reply after a default comment, a decision.overturned, or a decision.superseded that names the default's decision, by week of the default:",
      "  1 of 3 closed decisions closed by default (33%); reverted 1; audit would-defaults 1",
      "  2026-11-16: 1 of 2 closed by default (50%); reverted 1; audit would-defaults 1",
      "  2026-11-23: 0 of 1 closed by default (0%); reverted 0; audit would-defaults 0",
    ]);
  });

  it("prints a week that closed no decision with no share, not a zero", () => {
    const share: DefaultShare = {
      defaulted: 0,
      answered: 0,
      wouldDefault: 1,
      reverted: 0,
      defaultShare: null,
      weeks: [
        {
          week: "2026-11-23",
          defaulted: 0,
          answered: 0,
          wouldDefault: 1,
          reverted: 0,
          defaultShare: null,
        },
      ],
    };

    expect(defaultShareLines(share, true).slice(1)).toEqual([
      "  no decision closed since the first recorded default; reverted 0; audit would-defaults 1",
      "  2026-11-23: no decision closed; reverted 0; audit would-defaults 1",
    ]);
  });
});

describe("readDefaultShare with decision-supersedes off: main's share (#2777)", () => {
  it("reads the flag at the checkout's root, through its filesystem", async () => {
    vi.mocked(decisionSupersedesOn).mockResolvedValue(false);

    await readDefaultShare(CONTEXT);

    expect(decisionSupersedesOn).toHaveBeenCalledWith(FS, ROOT);
  });

  it("hands defaultShare no supersessions, so a later decision.superseded reverts no default, as on main", async () => {
    vi.mocked(decisionSupersedesOn).mockResolvedValue(false);

    await readDefaultShare(CONTEXT);

    expect(defaultShare).toHaveBeenCalledWith(
      expect.objectContaining({ superseded: [] }),
    );
  });

  it("answers supersedes false, so the text keeps main's heading and its not-measured line", async () => {
    vi.mocked(decisionSupersedesOn).mockResolvedValue(false);

    expect(await readDefaultShare(CONTEXT)).toEqual({
      share: SHARE_STUB,
      supersedes: false,
    });
  });

  it("fails with the flag reader's message, and computes no share, when the local overlay is malformed", async () => {
    vi.mocked(decisionSupersedesOn).mockRejectedValue(
      new FlagError("the local overlay is not valid JSON."),
    );

    expect(await readDefaultShare(CONTEXT)).toEqual({
      error: "the local overlay is not valid JSON.",
    });
    expect(defaultShare).not.toHaveBeenCalled();
  });
});

describe("defaultShareLines with decision-supersedes off: main's text (#2777)", () => {
  it("prints main's heading, which names no superseded decision, while the flag is off", () => {
    expect(defaultShareLines(SHARE_STUB, false)).toEqual([
      "Default share, from decision.defaulted by week of the default (an audit would-default counts apart); reverts are the owner's first reply after a default comment or a decision.overturned, by week of the default:",
      "  no default is recorded yet",
    ]);
  });
});
