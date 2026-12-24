import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { defaultShare, type DefaultShare } from "../flow/index.js";
import {
  DEFAULT_DECISION,
  ghList,
  ghPages,
  overturnEvents,
} from "../ledger/index.js";
import { decisionSupersedesOn } from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { openLedger } from "./ledger-commands.js";
import { markerCommentFilter, ownerLogin } from "./poll-helpers.js";
import { repoOf } from "./decision-default-reads.js";
import { readDefaultShare } from "./flow-ladder-default-share.js";

vi.mock("../flow/index.js", () => ({ defaultShare: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  DEFAULT_DECISION: { command: "decision default" },
  ghList: vi.fn(),
  ghPages: vi.fn(),
  overturnEvents: vi.fn(),
}));
vi.mock("../decision/index.js", () => ({ decisionSupersedesOn: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({
  ownerLogin: vi.fn(),
  markerCommentFilter: vi.fn(),
}));
vi.mock("./decision-default-reads.js", () => ({ repoOf: vi.fn() }));

const untouched = (): never => {
  throw new Error("the default share reads no file: its modules are mocked");
};
const FS = { exists: untouched } as unknown as FileSystem;
const CONTEXT = contextWith({
  runner: { run: vi.fn() },
  fs: FS,
  root: vi.fn(async () => "/repo"),
});
const REPO = "corekraft/kore";
const OWNER = "junners";
const COMMENTS = [
  { id: 1, user: { login: "someone", type: "User" } },
  { id: 2, user: { login: OWNER, type: "User" } },
];
const SHARE_STUB: DefaultShare = {
  defaulted: 0,
  answered: 0,
  wouldDefault: 0,
  reverted: 0,
  defaultShare: null,
  weeks: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(decisionSupersedesOn).mockResolvedValue(true);
  vi.mocked(repoOf).mockResolvedValue({ value: REPO });
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(markerCommentFilter).mockResolvedValue((rows) => rows);
  vi.mocked(openLedger).mockResolvedValue({
    ledger: {
      list: async ({ kind }: { kind: string }) => ({
        events:
          kind === "decision.defaulted"
            ? [{ number: 10, occurredAt: "2026-11-17T10:00:00Z" }]
            : [],
        skipped: [],
      }),
    },
  } as never);
  vi.mocked(ghList).mockResolvedValue([
    { number: 10, closedAt: "2026-11-17T10:00:00Z" },
  ]);
  vi.mocked(ghPages).mockResolvedValue(COMMENTS);
  vi.mocked(overturnEvents).mockReturnValue([]);
  vi.mocked(defaultShare).mockReturnValue(SHARE_STUB);
});

describe("readDefaultShare: the comments an overturn is read from pass the marker-known-authors filter", () => {
  it("hands overturnEvents only the comments the filter keeps, so an outside account's comment counts as no reply", async () => {
    const keep = vi.fn((rows: Record<string, unknown>[]) =>
      rows.filter((row) => row["id"] !== 1),
    );
    vi.mocked(markerCommentFilter).mockResolvedValue(keep);

    await readDefaultShare(CONTEXT);

    expect(keep).toHaveBeenCalledWith(COMMENTS, "the comments on issue #10");
    expect(overturnEvents).toHaveBeenCalledWith(
      10,
      [COMMENTS[1]],
      OWNER,
      DEFAULT_DECISION,
    );
  });

  it("refuses with the filter's message, and computes no share, when the filter refuses the comments", async () => {
    vi.mocked(markerCommentFilter).mockResolvedValue(
      () => "a comment carries no type, so no author can be checked.",
    );

    expect(await readDefaultShare(CONTEXT)).toEqual({
      error: "a comment carries no type, so no author can be checked.",
    });
    expect(defaultShare).not.toHaveBeenCalled();
  });

  it("refuses before any comment is read, when the filter cannot be built", async () => {
    const message =
      "The local overlay cannot be read, so the marker-known-authors flag cannot be read. Fix it, then rerun.";
    vi.mocked(markerCommentFilter).mockResolvedValue(message);

    expect(await readDefaultShare(CONTEXT)).toEqual({ error: message });
    expect(ghPages).not.toHaveBeenCalled();
    expect(defaultShare).not.toHaveBeenCalled();
  });
});
