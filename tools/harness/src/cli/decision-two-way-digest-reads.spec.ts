import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DigestSource } from "../decision/index.js";
import { revertedChanges } from "../flow/index.js";
import { ghJson, ghList, ghPagesUpTo, type Ledger } from "../ledger/index.js";
import { readDigestSource } from "./decision-two-way-digest-reads.js";
import { readFalls } from "./decision-two-way-digest-falls.js";
import { REPO, SINCE, context } from "./decision-two-way-digest-support.js";

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../flow/index.js");
vi.mock("./decision-two-way-digest-falls.js");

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

function listingOf(pulls: Record<string, unknown>[]) {
  return async (_runner: unknown, _what: string, args: string[]) => {
    const search = args[args.indexOf("--search") + 1] ?? "";
    const range = /^merged:(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(
      search,
    );
    if (range === null) {
      throw new Error(`the fake listing cannot read the search ${search}`);
    }
    const [, from, to] = range;
    return pulls
      .filter((pull) => {
        const day = String(pull["mergedAt"]).slice(0, 10);
        return day >= (from ?? "") && day <= (to ?? "");
      })
      .slice(0, LIMIT);
  };
}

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

  it("lists the merged pull requests from the window's first day through today, in one listing when it is under the limit, and reads no issue when the ledger has no default", async () => {
    const { ctx } = context({ since: SINCE });

    await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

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

describe("readDigestSource: a range past the listing limit", () => {
  it("returns each merged pull request once when the range holds more than the limit, by halving the windows", async () => {
    const pulls = Array.from({ length: 1500 }, (_, index) => ({
      ...MERGED,
      number: index + 1,
      mergedAt: `2026-11-${String(22 + (index % 9)).padStart(2, "0")}T10:00:00Z`,
    }));
    vi.mocked(ghList).mockImplementation(listingOf(pulls));
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(typeof source).toBe("object");
    const numbers = (source as DigestSource).pulls.map((pull) => pull.number);
    expect([...numbers].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 1500 }, (_, index) => index + 1),
    );
  });

  it("names the one day that alone holds the listing limit, and refuses with the caller's words", async () => {
    const pulls = [
      ...Array.from({ length: LIMIT }, (_, index) => ({
        ...MERGED,
        number: index + 1,
        mergedAt: "2026-11-22T10:00:00Z",
      })),
      { ...MERGED, number: LIMIT + 1, mergedAt: "2026-11-25T10:00:00Z" },
    ];
    vi.mocked(ghList).mockImplementation(listingOf(pulls));
    const { ctx } = context({ since: SINCE });

    const source = await readDigestSource(ctx, LEDGER, REPO, SINCE, HINT);

    expect(source).toBe(
      `gh pr list printed ${LIMIT} merged pull requests on 2026-11-22, the most one listing reads, so some would be missing. ${HINT}`,
    );
  });
});
