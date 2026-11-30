import { beforeEach, describe, expect, it, vi } from "vitest";
import { revertedChanges } from "../flow/index.js";
import { ghJson, ghList, ghPagesUpTo, type Ledger } from "../ledger/index.js";
import { readDigestSource } from "./decision-two-way-digest-reads.js";
import { readFalls } from "./decision-two-way-digest-falls.js";
import { REPO, SINCE, context } from "./decision-two-way-digest-support.js";

// The unit is readDigestSource: the reads the two-way digest needs for one window, gathered into the
// digest's sources. Its dependencies are mocked: the gh and ledger readers, the revert check, and the
// falls read. Each test asserts what it reads, what it hands back, and that it reads nothing past a failure.

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../flow/index.js");
vi.mock("./decision-two-way-digest-falls.js");

const list = vi.fn();
const LEDGER = { list } as unknown as Ledger;
const HINT = "Read a later window with decision two-way-digest --since <day>.";

const MERGED = {
  number: 2362,
  title: "Evidence proof",
  body: "Safety pattern: no-behaviour-change\n",
  headRefOid: "c".repeat(40),
  mergedAt: "2026-11-25T10:00:00Z",
  mergeCommit: { oid: "d".repeat(40) },
  labels: [{ name: "product-harness" }],
  reviews: [],
  comments: [],
};

const DEFAULTED = {
  number: 2264,
  title: "Decision: which store holds the backups?",
  labels: ["product-factory"],
  defaultedAt: "2026-11-24T09:00:00Z",
  overturned: false,
};

const PULL = {
  number: 2362,
  title: "Evidence proof",
  body: "Safety pattern: no-behaviour-change\n",
  labels: ["product-harness"],
  mergedAt: "2026-11-25T10:00:00Z",
  head: "c".repeat(40),
  reviews: [],
  comments: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(list).mockResolvedValue({ events: [] } as never);
  vi.mocked(ghJson).mockResolvedValue({
    title: "Decision: which store holds the backups?",
    labels: [{ name: "product-factory" }],
  });
  vi.mocked(ghList).mockResolvedValue([MERGED]);
  vi.mocked(ghPagesUpTo).mockResolvedValue({ entries: [] });
  vi.mocked(revertedChanges).mockReturnValue([]);
  vi.mocked(readFalls).mockResolvedValue([]);
});

describe("readDigestSource", () => {
  it("hands back the defaults, the merged pull requests, the reverted numbers and the falls of the window", async () => {
    vi.mocked(list)
      .mockResolvedValueOnce({
        events: [
          {
            kind: "decision.defaulted",
            number: 2264,
            occurredAt: "2026-11-24T09:00:00Z",
          },
        ],
      } as never)
      .mockResolvedValueOnce({ events: [] } as never);
    vi.mocked(revertedChanges).mockReturnValue([{ number: 2362 }] as never);
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(source).toEqual({
      defaults: [DEFAULTED],
      pulls: [PULL],
      reverted: new Set([2362]),
      falls: [],
    });
  });

  it("lists the merged pull requests from the window's first day on, and reads no issue when the ledger has no default", async () => {
    const { ctx } = context({ since: SINCE });

    await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(vi.mocked(ghList)).toHaveBeenCalledWith(
      expect.anything(),
      "pr list",
      expect.arrayContaining(["--search", "merged:>=2026-11-22"]),
    );
    expect(ghJson).not.toHaveBeenCalled();
  });

  it("hands back the falls' message and no sources when the ladder cannot be read", async () => {
    vi.mocked(readFalls).mockResolvedValue("flow ladder cannot read its facts");
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(source).toBe("flow ladder cannot read its facts");
  });

  it("hands back the listing's message and reads nothing past a refused pull request listing", async () => {
    vi.mocked(ghList).mockResolvedValue("gh pr list failed: rate limited");
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(source).toBe("gh pr list failed: rate limited");
    expect(vi.mocked(ghPagesUpTo)).not.toHaveBeenCalled();
    expect(vi.mocked(readFalls)).not.toHaveBeenCalled();
  });

  it("refuses a pull request listing at the limit with the caller's words, since the rest would be missing", async () => {
    vi.mocked(ghList).mockResolvedValue(
      Array.from({ length: 1000 }, () => MERGED),
    );
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(source).toBe(
      `gh pr list printed 1000 merged pull requests since 2026-11-22, the most one listing reads, so some would be missing. ${HINT}`,
    );
  });

  it("never tells its caller to pass a --since the caller may not have, whatever the listing limit", async () => {
    vi.mocked(ghList).mockResolvedValue(
      Array.from({ length: 1000 }, () => MERGED),
    );
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(source).not.toMatch(/Pass a later --since/);
  });
});
