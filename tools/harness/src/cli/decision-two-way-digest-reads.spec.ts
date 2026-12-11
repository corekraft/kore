import { beforeEach, describe, expect, it, vi } from "vitest";
import { revertedChanges } from "../flow/index.js";
import { ghJson, ghList, ghPagesUpTo, type Ledger } from "../ledger/index.js";
import { readDigestSource } from "./decision-two-way-digest-reads.js";
import { readFalls } from "./decision-two-way-digest-falls.js";
import { readDayWindows } from "./decision-two-way-digest-windows.js";
import { REPO, SINCE, context } from "./decision-two-way-digest-support.js";

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../flow/index.js");
vi.mock("./decision-two-way-digest-falls.js");
vi.mock("./decision-two-way-digest-windows.js");

const listOfKind = vi.fn();
const LEDGER = { listOfKind } as unknown as Ledger;
const HINT = "Read a later window with decision two-way-digest --since <day>.";
const LIMIT = 1000;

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

const COMMIT = {
  sha: "b".repeat(40),
  commit: {
    message: 'Revert "Change 2300 (#2300)"',
    committer: { date: "2026-11-26T08:00:00Z" },
  },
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
  vi.mocked(listOfKind).mockResolvedValue([] as never);
  vi.mocked(ghJson).mockResolvedValue({
    title: "Decision: which store holds the backups?",
    labels: [{ name: "product-factory" }],
  });
  vi.mocked(ghList).mockResolvedValue([MERGED]);
  vi.mocked(ghPagesUpTo).mockResolvedValue({ entries: [] });
  vi.mocked(revertedChanges).mockReturnValue([]);
  vi.mocked(readFalls).mockResolvedValue([]);
  vi.mocked(readDayWindows).mockImplementation(
    async (from, to, read, refuse) => {
      const got = await read(from, to);
      if (typeof got === "string") {
        return got;
      }
      return got.full ? refuse(from, got.entries.length) : got.entries;
    },
  );
});

describe("readDigestSource", () => {
  it("hands back the defaults, the merged pull requests, the reverted numbers and the falls of the window", async () => {
    vi.mocked(listOfKind)
      .mockResolvedValueOnce([
        {
          kind: "decision.defaulted",
          number: 2264,
          occurredAt: "2026-11-24T09:00:00Z",
        },
      ] as never)
      .mockResolvedValueOnce([] as never);
    vi.mocked(revertedChanges).mockReturnValue([{ number: 2362 }] as never);
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(listOfKind).toHaveBeenCalledWith("decision.defaulted", {
      since: `${SINCE}T00:00:00Z`,
    });
    expect(listOfKind).toHaveBeenCalledWith("decision.overturned");
    expect(source).toEqual({
      defaults: [DEFAULTED],
      pulls: [PULL],
      reverted: new Set([2362]),
      falls: [],
    });
  });

  it("reads the merged pull requests in windows from the window's first day through today, and reads no issue when the ledger has no default", async () => {
    const { ctx } = context({ since: SINCE });

    await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(readDayWindows).toHaveBeenCalledWith(
      SINCE,
      "2026-11-30",
      expect.any(Function),
      expect.any(Function),
    );
    expect(vi.mocked(ghList)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(ghList)).toHaveBeenCalledWith(
      expect.anything(),
      "pr list",
      expect.arrayContaining(["--search", "merged:2026-11-22..2026-11-30"]),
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

  it("never tells its caller to pass a --since the caller may not have, whatever the listing limit", async () => {
    vi.mocked(ghList).mockResolvedValue(
      Array.from({ length: LIMIT }, () => MERGED),
    );
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(source).not.toMatch(/Pass a later --since/);
  });
});

describe("readDigestSource: the commits on main", () => {
  it("reads the commits on main in one window from --since through today, and hands them on to the reverted check", async () => {
    vi.mocked(ghPagesUpTo).mockResolvedValue({ entries: [COMMIT] });
    const { ctx } = context({ since: SINCE });

    await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(ghPagesUpTo).toHaveBeenCalledWith(
      expect.anything(),
      "api commits",
      `repos/${REPO}/commits?sha=main&since=2026-11-22T00:00:00Z&until=2026-11-30T23:59:59Z`,
      SINCE,
    );
    expect(revertedChanges).toHaveBeenCalledWith(expect.any(Array), [
      {
        sha: "b".repeat(40),
        at: "2026-11-26T08:00:00Z",
        message: 'Revert "Change 2300 (#2300)"',
      },
    ]);
  });
});

describe("readDigestSource: a window past the listing limit", () => {
  it("hands back the day's refusal with the listing's count and the caller's words", async () => {
    vi.mocked(ghList).mockResolvedValue(
      Array.from({ length: LIMIT }, () => MERGED),
    );
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(source).toBe(
      `gh pr list printed ${LIMIT} merged pull requests on 2026-11-22, the most one listing reads, so some would be missing. ${HINT}`,
    );
  });

  it("hands back the commit listing's refusal with its count and the caller's words", async () => {
    vi.mocked(ghPagesUpTo).mockResolvedValue({
      entries: Array.from({ length: LIMIT }, () => COMMIT),
      warning: "gh api commits reached back only to 2026-11-20.",
    });
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(source).toBe(
      `gh api commits printed ${LIMIT} commits on 2026-11-22, the most one listing reads, so some would be missing. ${HINT}`,
    );
  });
});
