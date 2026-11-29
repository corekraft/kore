import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadyItem } from "../queue/index.js";
import { contextWith } from "./command-support.js";
import { bdPriorities } from "./queue-bd.js";
import { gh, listRows } from "./queue-gh.js";
import {
  graphOf,
  openIssues,
  productsOf,
  rankingOf,
} from "./queue-lanes-ready.js";
import { readMergeQueue } from "./queue-merge-read.js";
import { itemsOf } from "../queue/index.js";

// Each read is another unit's (ADR 0098): this spec fixes what each returns and checks what the
// reader asks each for and how it turns the rows into the planner's input.
vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));
vi.mock("./queue-bd.js", () => ({ bdPriorities: vi.fn() }));
vi.mock("./queue-lanes-ready.js", () => ({
  openIssues: vi.fn(),
  graphOf: vi.fn(),
  productsOf: vi.fn(),
  rankingOf: vi.fn(),
}));
vi.mock("../queue/index.js", () => ({ itemsOf: vi.fn() }));

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const ITEMS = new Map<number, ReadyItem>([
  [
    2230,
    { number: 2230, priority: 1, unblocks: 0, class: "standard", score: 0 },
  ],
]);

const row = (overrides: Record<string, unknown> = {}) => ({
  number: 7,
  headRefOid: HEAD,
  mergeStateStatus: "CLEAN",
  body: "Summary.\n\nRefs #2230\n",
  reviews: [{ state: "APPROVED", commit: { oid: HEAD } }],
  ...overrides,
});

/** The status payload gh api returns for a commit: the latest status per context. */
const statusAt = (state: string | undefined) =>
  JSON.stringify({
    state: "pending",
    statuses: state === undefined ? [] : [{ context: "kore/evidence", state }],
  });

const repoRead = { context: contextWith({}), root: "/repo", repo: "o/r" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(openIssues).mockResolvedValue([]);
  vi.mocked(graphOf).mockReturnValue({ nodes: new Map(), edges: [] });
  vi.mocked(productsOf).mockReturnValue(new Map());
  vi.mocked(rankingOf).mockResolvedValue(null);
  vi.mocked(bdPriorities).mockResolvedValue(new Map());
  vi.mocked(itemsOf).mockReturnValue(ITEMS);
});

describe("readMergeQueue", () => {
  it("reads each open pull request's head, merge state, approval and referenced issue", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(gh).mockResolvedValue(statusAt("success"));
    const input = await readMergeQueue(
      repoRead.context,
      repoRead.root,
      repoRead.repo,
    );
    expect(vi.mocked(listRows).mock.calls[0]?.[3]).toEqual([
      "pr",
      "list",
      "--state",
      "open",
      "--json",
      "number,headRefOid,mergeStateStatus,body,reviews",
    ]);
    expect(input.prs).toEqual([
      {
        number: 7,
        head: HEAD,
        approved: true,
        behindMain: false,
        evidenceHead: HEAD,
        issue: 2230,
      },
    ]);
  });

  it("counts an approval only on the head it is for, never on an older commit", async () => {
    vi.mocked(listRows).mockResolvedValue([
      row({ reviews: [{ state: "APPROVED", commit: { oid: OLD } }] }),
    ]);
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    expect(pr?.approved).toBe(false);
    expect(gh).not.toHaveBeenCalled();
  });

  it("marks a pull request behind main, and reads no evidence for it", async () => {
    vi.mocked(listRows).mockResolvedValue([
      row({ mergeStateStatus: "BEHIND" }),
    ]);
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    expect(pr).toMatchObject({ behindMain: true, evidenceHead: undefined });
    expect(gh).not.toHaveBeenCalled();
  });
});

describe("readMergeQueue: evidence and priorities", () => {
  it("reads the kore/evidence status at the head, and names no evidence unless it succeeded", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(gh).mockResolvedValue(statusAt("failure"));
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    expect(vi.mocked(gh).mock.calls[0]?.[1]).toEqual([
      "api",
      `repos/o/r/commits/${HEAD}/status`,
    ]);
    expect(pr?.evidenceHead).toBeUndefined();
  });

  it("refuses an unreadable commit status, naming the head and the rerun", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(gh).mockResolvedValue("<html>not json</html>");
    await expect(
      readMergeQueue(repoRead.context, repoRead.root, repoRead.repo),
    ).rejects.toThrow(`unreadable commit status for ${HEAD.slice(0, 7)}`);
  });

  it("leaves a pull request with no referenced issue out of the priorities, and reports the ranking", async () => {
    vi.mocked(listRows).mockResolvedValue([row({ body: "No reference." })]);
    vi.mocked(gh).mockResolvedValue(statusAt("success"));
    vi.mocked(rankingOf).mockResolvedValue({
      products: new Map(),
      capabilities: new Map(),
    });
    const input = await readMergeQueue(
      repoRead.context,
      repoRead.root,
      repoRead.repo,
    );
    expect(input.prs[0]?.issue).toBeUndefined();
    expect(input.ranked).toBe(true);
    expect(input.priorities).toBe(ITEMS);
  });
});
