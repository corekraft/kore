import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { run } from "./pr-read.js";
import { carriedTrail } from "./verdict-trail-carry.js";
import { carriedTrailOf, trailOf } from "./verdict-trail.js";

vi.mock("./pr-read.js", () => ({ run: vi.fn() }));
vi.mock("./verdict-trail-carry.js", () => ({ carriedTrail: vi.fn() }));
vi.mock("../sender/index.js", () => ({
  readSender: vi.fn((body: string) =>
    body.startsWith("SIGNED ")
      ? { command: body.slice("SIGNED ".length) }
      : undefined,
  ),
  withoutSender: vi.fn((body: string) => body),
}));
vi.mock("./send-back.js", () => ({
  sendBackHead: vi.fn(() => undefined),
  sendBackReason: vi.fn(() => undefined),
}));

const APPROVED = {
  author: { login: "kore-judge[bot]", type: "Bot" },
  state: "APPROVED",
  body: "SIGNED judge approve",
  commit: { oid: "abc1234" },
  submittedAt: "2026-01-02T03:00:00Z",
};

const scope = {
  root: "/root",
  repo: "corekraft/kore",
  pr: 42,
  owner: "junners",
  rerun: "harness judge merge 42",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(carriedTrail).mockImplementation(async (_context, _scope, trail) =>
    Promise.resolve(trail),
  );
});

describe("carriedTrailOf parses a PR record and hands the trail to the carry", () => {
  it("parses the reviews and comments of the record, then passes the trail and the record to the carry", async () => {
    const context = {} as CommandContext;
    const record = {
      baseRefName: "main",
      headRefOid: "def5678",
      reviews: [APPROVED],
      comments: [],
    };

    await carriedTrailOf(
      context,
      { root: "/root", repo: "corekraft/kore" },
      record,
      42,
      "junners",
    );

    expect(carriedTrail).toHaveBeenCalledWith(
      context,
      { root: "/root", repo: "corekraft/kore" },
      expect.objectContaining({
        approvals: [
          expect.objectContaining({ kind: "judge", commit: "abc1234" }),
        ],
      }),
      record,
    );
  });

  it("returns what the carry gives back", async () => {
    const carried = { approvals: [], sendBacks: [], carries: [] };
    vi.mocked(carriedTrail).mockResolvedValue(carried);

    expect(
      await carriedTrailOf(
        {} as CommandContext,
        { root: "/root", repo: "corekraft/kore" },
        {
          baseRefName: "main",
          headRefOid: "def5678",
          reviews: [],
          comments: [],
        },
        42,
        "junners",
      ),
    ).toBe(carried);
  });
});

const VIEW = { baseRefName: "main", headRefOid: "def5678" };
const REST_REVIEW = {
  state: "APPROVED",
  body: "SIGNED judge approve",
  commit_id: "abc1234",
  submitted_at: "2026-01-02T03:00:00Z",
  user: { login: "kore-judge[bot]", type: "Bot" },
};

function answerGh(): void {
  vi.mocked(run).mockImplementation(async (_context, _root, args) => {
    if (args[0] === "pr") {
      return JSON.stringify(VIEW);
    }
    return args[1]?.includes("/reviews")
      ? JSON.stringify([[REST_REVIEW]])
      : "[[]]";
  });
}

describe("trailOf reads the PR once and hands its trail to the carry", () => {
  it("reads the base and head through gh pr view, and the reviews and comments through REST, then parses them", async () => {
    answerGh();
    const context = {} as CommandContext;

    const trail = await trailOf(context, scope);

    expect(run).toHaveBeenCalledWith(
      context,
      "/root",
      [
        "pr",
        "view",
        "42",
        "--json",
        "baseRefName,headRefOid",
        "--repo",
        "corekraft/kore",
      ],
      42,
      "Check `gh auth status` and the PR number, then rerun `harness judge merge 42`.",
    );
    expect(run).toHaveBeenCalledWith(
      context,
      "/root",
      ["api", "repos/corekraft/kore/pulls/42/reviews", "--paginate", "--slurp"],
      42,
      "Check `gh auth status` and the PR number, then rerun `harness judge merge 42`.",
    );
    expect(trail.approvals).toHaveLength(1);
  });

  it("returns what the carry gives back for the parsed trail and the PR record", async () => {
    const carried = { approvals: [], sendBacks: [], carries: [] };
    vi.mocked(carriedTrail).mockResolvedValue(carried);
    answerGh();
    const context = {} as CommandContext;

    expect(await trailOf(context, scope)).toBe(carried);
    expect(carriedTrail).toHaveBeenCalledWith(
      context,
      scope,
      expect.objectContaining({ approvals: [expect.anything()] }),
      expect.objectContaining({ headRefOid: "def5678" }),
    );
  });
});
