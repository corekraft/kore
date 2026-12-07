import { describe, expect, it, vi } from "vitest";
import { checkedPrecheck, repoOf, reviewersOf } from "./judge-shared.js";
import { ownerLoginFor } from "./judge-owner.js";
import { appModeOf } from "./judge-target.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { contextOf, OK, REPO, reportOf } from "./judge-command-support.js";

vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({ ownerLoginFor: vi.fn() }));
vi.mock("./judge-target.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-target.js")>()),
  appModeOf: vi.fn(),
}));

const HEAD = "abc1234";
const OWNER = "junners";
const APP = "corekraft/undercurrent";
const JUDGE_LINE = "sender: judge kore-judge (judge approve)";
const SEND_BACK = (head: string) =>
  `sender: judge kore-judge (judge send-back)\nSent back by the judge: the diff is empty\n\nhead ${head}`;

const judgeApproval = (at: string, commit = HEAD) => ({
  author: { login: "kore-judge" },
  state: "APPROVED",
  body: JUDGE_LINE,
  commit: { oid: commit },
  submittedAt: at,
});
const ownerApproval = (at: string) => ({
  author: { login: OWNER },
  state: "APPROVED",
  body: "",
  commit: { oid: HEAD },
  submittedAt: at,
});
const sendBack = (at: string, head = HEAD) => ({
  author: { login: "kore-judge" },
  body: SEND_BACK(head),
  createdAt: at,
});

const EARLY = "2026-01-02T03:00:00Z";
const SENT = "2026-01-02T04:00:00Z";
const LATE = "2026-01-02T05:00:00Z";

function verdicts(reviews: unknown[], comments: unknown[] = []): string {
  return JSON.stringify({ reviews, comments });
}

function setup(
  stdout: string,
  options: Record<string, string | boolean> = {},
  json = false,
) {
  const made = contextOf("42", options, json);
  made.run.mockImplementation(async (_cmd: string, args: string[]) =>
    args.includes("reviews,comments") ? { ...OK, stdout } : OK,
  );
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
  vi.mocked(repoOf).mockResolvedValue(
    typeof options["repo"] === "string" ? options["repo"] : REPO,
  );
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(ownerLoginFor).mockResolvedValue(OWNER);
  vi.mocked(appModeOf).mockResolvedValue(false);
  return made;
}

const merged = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.filter(([, args]) => (args as string[]).includes("--squash"));

describe("harness judge merge: a send-back then a merge attempt", () => {
  it("refuses a head the judge sent back with no approval after it, naming the send-back, and merges nothing", async () => {
    const { context, run, stderr } = setup(verdicts([], [sendBack(SENT)]));

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(merged(run)).toEqual([]);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        `the judge sent head abc1234 back on ${SENT} with the reason "the diff is empty"`,
      ),
    );
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("rerun `harness judge approve 42`"),
    );
  });

  it("refuses a head the judge approved before it sent the head back", async () => {
    const { context, run } = setup(
      verdicts([judgeApproval(EARLY)], [sendBack(SENT)]),
    );

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(merged(run)).toEqual([]);
  });
});

describe("harness judge merge: a send-back then an approval of the same head", () => {
  it("merges on the judge approval newer than the send-back, and says which approval it merged on", async () => {
    const { context, run, stdout } = setup(
      verdicts([judgeApproval(LATE)], [sendBack(SENT)]),
    );

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(merged(run)).toHaveLength(1);
    expect(stdout).toHaveBeenCalledWith(
      `PR #42: squash-merged at abc1234 on the judge approval by kore-judge at ${LATE}\n`,
    );
  });

  it("keeps the owner approval that comes after a send-back working", async () => {
    const { context, run, stdout } = setup(
      verdicts([ownerApproval(LATE)], [sendBack(SENT)]),
    );

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(merged(run)).toHaveLength(1);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining(`on the owner approval by junners at ${LATE}`),
    );
  });

  it("ignores a send-back of an older head when the newer head has its approval", async () => {
    const { context, run } = setup(
      verdicts([judgeApproval(LATE)], [sendBack(SENT, "0123456")]),
    );

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(merged(run)).toHaveLength(1);
  });
});

describe("harness judge merge: a head with no approval", () => {
  it("refuses a PR that has no judge or owner approval on its head, and says to approve it", async () => {
    const { context, run, stderr } = setup(verdicts([]));

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(merged(run)).toEqual([]);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "head abc1234 has no judge approval and no owner approval",
      ),
    );
  });

  it("refuses a head approved only at an older commit", async () => {
    const { context, run } = setup(verdicts([judgeApproval(LATE, "0123456")]));

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(merged(run)).toEqual([]);
  });

  it("refuses a head approved by a login that is neither the judge nor the owner", async () => {
    const { context, run } = setup(
      verdicts([
        { ...ownerApproval(LATE), author: { login: "someone" }, body: "" },
      ]),
    );

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(merged(run)).toEqual([]);
  });
});

describe("harness judge merge: an unreadable verdict list", () => {
  it("refuses to merge when gh prints verdicts that cannot be read", async () => {
    const { context, run, stderr } = setup("not json");

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(merged(run)).toEqual([]);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("unreadable"));
  });
});

describe("harness judge merge: the verdict it reads", () => {
  it("reads the reviews and comments of the head the precheck verified, through one gh pr view", async () => {
    const { context, run } = setup(verdicts([judgeApproval(LATE)]));

    await mergeCommands.merge?.run(context);
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "view", "42", "--json", "reviews,comments", "--repo", REPO],
      expect.anything(),
    );
  });

  it("refuses an approval of another commit even when it is the newest review", async () => {
    const { context, run } = setup(verdicts([judgeApproval(LATE, "zzz9999")]));

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(merged(run)).toEqual([]);
  });

  it("prints the approval it merged on under --json", async () => {
    const { context, stdout } = setup(
      verdicts([judgeApproval(LATE)]),
      {},
      true,
    );

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({
        pr: 42,
        merged: true,
        head: HEAD,
        approval: { kind: "judge", by: "kore-judge", at: LATE },
      })}\n`,
    );
  });
});

describe("harness judge merge: an app pull request", () => {
  it("applies the same verdict gate to a pull request of another repository, and names --repo in the rerun", async () => {
    const { context, run, stderr } = setup(verdicts([]), { repo: APP });
    vi.mocked(appModeOf).mockResolvedValue(true);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(merged(run)).toEqual([]);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(`run \`harness judge approve 42 --repo ${APP}\``),
    );
  });

  it("merges an app pull request whose head carries a judge approval after its send-back", async () => {
    const { context, run } = setup(
      verdicts([judgeApproval(LATE)], [sendBack(SENT)]),
      { repo: APP },
    );
    vi.mocked(appModeOf).mockResolvedValue(true);

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(merged(run)).toHaveLength(1);
  });
});
