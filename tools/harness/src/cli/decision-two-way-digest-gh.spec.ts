import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  renderTwoWayDigest,
  twoWayDigestFalls,
  twoWayDigestItems,
} from "../decision/index.js";
import { ghJson, ghList, ghPagesUpTo } from "../ledger/index.js";
import { revertedChanges } from "../flow/index.js";
import { twoWayDigestCommands } from "./decision-two-way-digest-commands.js";
import { readFalls } from "./decision-two-way-digest-falls.js";
import {
  DIGEST,
  OWNER,
  REPO,
  SINCE,
  context,
  ghPull,
  ledgerWith,
} from "./decision-two-way-digest-support.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

// The merged pull requests and the reverts come from GitHub: the gh reads are mocked, so each test
// asserts what the command asks GitHub for, and what it hands the digest. The window, the defaults and
// the output are in decision-two-way-digest-commands.spec.ts.

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../flow/index.js");
vi.mock("./ledger-commands.js");
vi.mock("./poll-helpers.js");
vi.mock("./decision-two-way-digest-falls.js");

const run = () => twoWayDigestCommands["two-way-digest"];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(ghJson).mockResolvedValue({ nameWithOwner: REPO });
  vi.mocked(ghList).mockResolvedValue([]);
  vi.mocked(ghPagesUpTo).mockResolvedValue({ entries: [] });
  vi.mocked(revertedChanges).mockReturnValue([]);
  vi.mocked(twoWayDigestItems).mockResolvedValue([]);
  vi.mocked(renderTwoWayDigest).mockReturnValue(DIGEST);
  vi.mocked(openLedger).mockResolvedValue({ ledger: ledgerWith([]).ledger });
  vi.mocked(readFalls).mockResolvedValue([]);
  vi.mocked(twoWayDigestFalls).mockReturnValue([]);
});

describe("decision two-way-digest: the merged pull requests", () => {
  it("reads the merged pull requests from the day of --since on, by the merged search", async () => {
    const { ctx } = context();

    await run()?.run(ctx);

    expect(ghList).toHaveBeenCalledWith(
      expect.anything(),
      "pr list",
      expect.arrayContaining([
        "--repo",
        REPO,
        "--state",
        "merged",
        "--search",
        `merged:>=${SINCE}`,
      ]),
    );
  });
});

describe("decision two-way-digest: the merged pull request listing", () => {
  it("asks gh for each merged pull request's head commit, which names the status the evidence link reads", async () => {
    const { ctx } = context();

    await run()?.run(ctx);

    expect(ghList).toHaveBeenCalledWith(
      expect.anything(),
      "pr list",
      expect.arrayContaining([
        "--json",
        "number,title,body,labels,mergedAt,mergeCommit,headRefOid,reviews,comments",
      ]),
    );
  });

  it("passes each merged pull request with its approvals and its merge commit", async () => {
    vi.mocked(ghList).mockResolvedValue([
      ghPull(2362, {
        reviews: [
          {
            author: { login: OWNER },
            state: "APPROVED",
            submittedAt: "2026-11-25T09:00:00Z",
          },
        ],
        comments: [
          {
            author: { login: "someone" },
            body: "looks good",
            createdAt: "2026-11-25T08:00:00Z",
          },
        ],
      }),
    ]);
    const { ctx } = context();

    await run()?.run(ctx);

    expect(vi.mocked(twoWayDigestItems).mock.calls[0]?.[0]).toMatchObject({
      since: SINCE,
      owner: OWNER,
      pulls: [
        {
          number: 2362,
          title: "Change 2362",
          body: "Safety pattern: no-behaviour-change\n",
          labels: ["product-harness"],
          mergedAt: "2026-11-25T10:00:00Z",
          head: String(2362).padStart(40, "c"),
          reviews: [
            { author: OWNER, state: "APPROVED", at: "2026-11-25T09:00:00Z" },
          ],
          comments: [
            {
              author: "someone",
              body: "looks good",
              at: "2026-11-25T08:00:00Z",
            },
          ],
        },
      ],
    });
    expect(revertedChanges).toHaveBeenCalledWith(
      [
        {
          number: 2362,
          mergedAt: "2026-11-25T10:00:00Z",
          mergeCommit: String(2362).padStart(40, "a"),
        },
      ],
      [],
    );
  });
});

describe("decision two-way-digest: a listing that cannot be read whole", () => {
  it("refuses a listing of 1000 merged pull requests, which would drop the rest, and names --since", async () => {
    vi.mocked(ghList).mockResolvedValue(
      Array.from({ length: 1000 }, (_, i) => ghPull(i + 1)),
    );
    const { ctx, deps } = context();

    expect(await run()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("--since"),
    );
    expect(twoWayDigestItems).not.toHaveBeenCalled();
  });

  it("fails with the gh message when the pull request listing fails", async () => {
    vi.mocked(ghList).mockResolvedValue("gh pr list failed: rate limited");
    const { ctx, deps } = context();

    expect(await run()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("gh pr list failed: rate limited"),
    );
  });
});

describe("decision two-way-digest: reverts on main", () => {
  it("reads the commits on main from --since, and passes the reverted pull requests on", async () => {
    vi.mocked(ghPagesUpTo).mockResolvedValue({
      entries: [
        {
          sha: "b".repeat(40),
          commit: {
            message: 'Revert "Change 2300 (#2300)"',
            committer: { date: "2026-11-26T08:00:00Z" },
          },
        },
      ],
    });
    vi.mocked(revertedChanges).mockReturnValue([
      { number: 2300, week: "2026-11-23", revertedBy: "b".repeat(40) },
    ]);
    const { ctx } = context();

    await run()?.run(ctx);

    expect(ghPagesUpTo).toHaveBeenCalledWith(
      expect.anything(),
      "api commits",
      expect.stringContaining("sha=main"),
      SINCE,
    );
    expect(vi.mocked(twoWayDigestItems).mock.calls[0]?.[0].reverted).toEqual(
      new Set([2300]),
    );
  });

  it("fails with the gh message when the commit listing on main fails", async () => {
    vi.mocked(ghPagesUpTo).mockResolvedValue(
      "gh api commits failed: no network",
    );
    const { ctx, deps } = context();

    expect(await run()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("gh api commits failed: no network"),
    );
    expect(twoWayDigestItems).not.toHaveBeenCalled();
  });

  it("refuses a commit listing past its bound with this command's message naming --since, not the poll's", async () => {
    vi.mocked(ghPagesUpTo).mockResolvedValue({
      entries: Array.from({ length: 1000 }, () => ({})),
      warning:
        "gh api commits reached back only to 2026-11-20 after 1000 entries (MAX_PAGES in github-gh.ts). What it read is recorded.",
    });
    const { ctx, deps } = context();

    expect(await run()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining(`printed 1000 commits since ${SINCE}`),
    );
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("Pass a later --since."),
    );
    expect(deps.stderr).not.toHaveBeenCalledWith(
      expect.stringContaining("MAX_PAGES"),
    );
    expect(twoWayDigestItems).not.toHaveBeenCalled();
  });
});
