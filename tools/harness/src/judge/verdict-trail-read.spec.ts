import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { run } from "./pr-read.js";
import { carriedTrail } from "./verdict-trail-carry.js";
import { trailOf } from "./verdict-trail.js";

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
  author: { login: "kore-judge" },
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

describe("trailOf reads the PR once and hands its trail to the carry", () => {
  it("reads the reviews, comments, base and head through one gh pr view, then parses them", async () => {
    vi.mocked(run).mockResolvedValue(
      JSON.stringify({
        baseRefName: "main",
        headRefOid: "def5678",
        reviews: [APPROVED],
        comments: [],
      }),
    );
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
        "baseRefName,headRefOid,reviews,comments",
        "--repo",
        "corekraft/kore",
      ],
      42,
      "Check `gh auth status` and the PR number, then rerun `harness judge merge 42`.",
    );
    expect(trail.approvals).toHaveLength(1);
  });

  it("returns what the carry gives back for the parsed trail and the PR record", async () => {
    const carried = { approvals: [], sendBacks: [], carries: [] };
    vi.mocked(carriedTrail).mockResolvedValue(carried);
    vi.mocked(run).mockResolvedValue(
      JSON.stringify({
        baseRefName: "main",
        headRefOid: "def5678",
        reviews: [APPROVED],
        comments: [],
      }),
    );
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
