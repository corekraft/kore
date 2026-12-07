import { describe, expect, it } from "vitest";
import { JudgeError } from "./errors.js";
import {
  approvalFor,
  approvalText,
  hasJudgeApproval,
  readTrail,
  type Trail,
} from "./verdict-trail.js";

const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const OLD = "0123456789abcdef0123456789abcdef01234567";
const OWNER = "junners";
const JUDGE_LINE = "sender: judge kore-judge (judge approve)";
const SEND_BACK_LINE = "sender: judge kore-judge (judge send-back)";
const APPROVE = "harness judge approve 42";
const MERGE = "harness judge merge 42";
const AT = {
  approveEarly: "2026-01-02T03:00:00Z",
  sendBack: "2026-01-02T04:00:00Z",
  approveLate: "2026-01-02T05:00:00Z",
};

interface ReviewOver {
  login?: string;
  state?: string;
  body?: string | null;
  oid?: string;
  submittedAt?: string;
}

interface CommentOver {
  login?: string;
  body?: string;
  createdAt?: string;
}

const review = (over: ReviewOver = {}) => ({
  author: { login: over.login ?? "kore-judge" },
  state: over.state ?? "APPROVED",
  body: over.body === undefined ? JUDGE_LINE : over.body,
  commit: { oid: over.oid ?? HEAD },
  submittedAt: over.submittedAt ?? AT.approveEarly,
});

const sendBackBody = (reason: string, head: string, sender = SEND_BACK_LINE) =>
  `${sender}\nSent back by the judge: ${reason}\n\nhead ${head}`;

const comment = (over: CommentOver = {}) => ({
  author: { login: over.login ?? "kore-judge" },
  body: over.body ?? sendBackBody("the diff is empty", HEAD),
  createdAt: over.createdAt ?? AT.sendBack,
});

const json = (reviews: unknown[], comments: unknown[] = []) =>
  JSON.stringify({ reviews, comments });

const trailOf = (reviews: unknown[], comments: unknown[] = []): Trail =>
  readTrail(json(reviews, comments), 42, OWNER);

describe("readTrail", () => {
  it("reads an APPROVED review signed as judge approve as a judge approval of its commit", () => {
    expect(readTrail(json([review()]), 42, OWNER).approvals).toEqual([
      { kind: "judge", login: "kore-judge", commit: HEAD, at: AT.approveEarly },
    ]);
  });

  it("reads an APPROVED review by the owner with no agent sender line as an owner approval", () => {
    const owned = review({ login: OWNER, body: "" });
    expect(readTrail(json([owned]), 42, OWNER).approvals).toEqual([
      { kind: "owner", login: OWNER, commit: HEAD, at: AT.approveEarly },
    ]);
  });

  it("drops an owner-login review that an agent signed, since an agent's review is no owner approval", () => {
    const agent = review({
      login: OWNER,
      body: JUDGE_LINE.replace("judge approve", "judge send-back"),
    });
    expect(readTrail(json([agent]), 42, OWNER).approvals).toEqual([]);
  });

  it("counts a judge approve signed by any login, since the judge pane's login varies", () => {
    expect(
      readTrail(json([review({ login: "someone" })]), 42, OWNER).approvals,
    ).toEqual([
      { kind: "judge", login: "someone", commit: HEAD, at: AT.approveEarly },
    ]);
  });

  it("ignores a changes-requested review, and an unsigned review by a non-owner login", () => {
    const reviews = [
      review({ state: "CHANGES_REQUESTED" }),
      review({ login: "someone", body: "" }),
    ];
    expect(readTrail(json(reviews), 42, OWNER).approvals).toEqual([]);
  });

  it("reads a send-back comment for its head, reason, author and time", () => {
    expect(readTrail(json([], [comment()]), 42, OWNER).sendBacks).toEqual([
      {
        head: HEAD,
        reason: "the diff is empty",
        login: "kore-judge",
        at: AT.sendBack,
      },
    ]);
  });

  it("reads a send-back whose sender line is missing, as the precheck does", () => {
    const bare = comment({
      body: `Sent back by the judge: old\n\nhead ${HEAD}`,
    });
    expect(readTrail(json([], [bare]), 42, OWNER).sendBacks).toHaveLength(1);
  });

  it("ignores comments that are not a send-back", () => {
    const others = [
      comment({ body: "principles-review: No violations." }),
      comment({ body: "Sent back by the judge: no head line here" }),
    ];
    expect(readTrail(json([], others), 42, OWNER).sendBacks).toEqual([]);
  });
});

describe("readTrail refuses an unreadable verdict list", () => {
  it.each([
    ["the output is not JSON", "not json"],
    ["the reviews list is missing", JSON.stringify({ comments: [] })],
    ["the comments list is missing", JSON.stringify({ reviews: [] })],
    [
      "an approval has no submit time",
      json([{ ...review(), submittedAt: undefined }]),
    ],
    ["an approval has no commit", json([{ ...review(), commit: undefined }])],
    [
      "a comment has no time",
      json([], [{ ...comment(), createdAt: undefined }]),
    ],
  ])("refuses an unreadable verdict list when %s", (_name, stdout) => {
    expect(() => readTrail(stdout, 42, OWNER)).toThrow(JudgeError);
    expect(() => readTrail(stdout, 42, OWNER)).toThrow(
      /verdicts? .*cannot be read|unreadable/,
    );
  });
});

describe("approvalFor: a send-back then a merge attempt", () => {
  it("refuses a head the judge sent back and no one approved, and names the send-back", () => {
    const trail = trailOf([], [comment()]);
    expect(() =>
      approvalFor(trail, HEAD, 42, { approve: APPROVE, merge: MERGE }),
    ).toThrow(JudgeError);
    expect(() =>
      approvalFor(trail, HEAD, 42, { approve: APPROVE, merge: MERGE }),
    ).toThrow(
      `PR #42 was not merged: the judge sent head abc1234 back on ${AT.sendBack} with the reason "the diff is empty", and no approval of that head is newer than it. Next step: rerun \`${APPROVE}\` once the precheck passes, to approve this head again, or have the writer push a new head for the judge to verify.`,
    );
  });

  it("refuses a head approved before the judge sent it back, and names the send-back", () => {
    const trail = trailOf(
      [review({ submittedAt: AT.approveEarly })],
      [comment()],
    );
    expect(() =>
      approvalFor(trail, HEAD, 42, { approve: APPROVE, merge: MERGE }),
    ).toThrow(/sent head abc1234 back on 2026-01-02T04:00:00Z/);
  });

  it("refuses a send-back made at the same second as the approval, since the order is unknown", () => {
    const trail = trailOf(
      [review({ submittedAt: AT.sendBack })],
      [comment({ createdAt: AT.sendBack })],
    );
    expect(() =>
      approvalFor(trail, HEAD, 42, { approve: APPROVE, merge: MERGE }),
    ).toThrow(JudgeError);
  });
});

describe("approvalFor: a send-back then an approval of the same head", () => {
  it("merges on the judge approval that is newer than the send-back, and says which it is", () => {
    const trail = trailOf(
      [review({ submittedAt: AT.approveLate })],
      [comment({ createdAt: AT.sendBack })],
    );
    const approval = approvalFor(trail, HEAD, 42, {
      approve: APPROVE,
      merge: MERGE,
    });
    expect(approval).toEqual({
      kind: "judge",
      login: "kore-judge",
      commit: HEAD,
      at: AT.approveLate,
    });
    expect(approvalText(approval)).toBe(
      `the judge approval by kore-judge at ${AT.approveLate}`,
    );
  });

  it("keeps an owner approval newer than the send-back working", () => {
    const trail = trailOf(
      [review({ login: OWNER, body: "", submittedAt: AT.approveLate })],
      [comment({ createdAt: AT.sendBack })],
    );
    const approval = approvalFor(trail, HEAD, 42, {
      approve: APPROVE,
      merge: MERGE,
    });
    expect(approvalText(approval)).toBe(
      `the owner approval by junners at ${AT.approveLate}`,
    );
  });

  it("does not let an approval of an older head clear a send-back of this head", () => {
    const trail = trailOf(
      [review({ oid: OLD, submittedAt: AT.approveLate })],
      [comment({ createdAt: AT.sendBack })],
    );
    expect(() =>
      approvalFor(trail, HEAD, 42, { approve: APPROVE, merge: MERGE }),
    ).toThrow(/sent head abc1234 back/);
  });

  it("does not let a send-back of an older head block the approval of this head", () => {
    const trail = trailOf(
      [review({ submittedAt: AT.approveLate })],
      [
        comment({
          body: sendBackBody("old reason", OLD),
          createdAt: AT.sendBack,
        }),
      ],
    );
    expect(
      approvalFor(trail, HEAD, 42, { approve: APPROVE, merge: MERGE }).at,
    ).toBe(AT.approveLate);
  });
});

describe("approvalFor: a head with no approval", () => {
  it("refuses a head with no judge or owner approval, and says to approve it", () => {
    expect(() =>
      approvalFor(trailOf([]), HEAD, 42, { approve: APPROVE, merge: MERGE }),
    ).toThrow(
      `PR #42 was not merged: head abc1234 has no judge approval and no owner approval. Next step: run \`${APPROVE}\` once the precheck passes, or have the owner approve that head on GitHub; then rerun \`${MERGE}\`.`,
    );
  });

  it("refuses a head that only an approval of an older head covers", () => {
    expect(() =>
      approvalFor(trailOf([review({ oid: OLD })]), HEAD, 42, {
        approve: APPROVE,
        merge: MERGE,
      }),
    ).toThrow(/has no judge approval and no owner approval/);
  });

  it("refuses a head approved only by a login that is neither the judge nor the owner", () => {
    expect(() =>
      approvalFor(trailOf([review({ login: "someone", body: "" })]), HEAD, 42, {
        approve: APPROVE,
        merge: MERGE,
      }),
    ).toThrow(/has no judge approval and no owner approval/);
  });

  it("merges on the newest approval when several stand", () => {
    const trail = trailOf([
      review({ submittedAt: AT.approveEarly }),
      review({ login: OWNER, body: "", submittedAt: AT.approveLate }),
    ]);
    expect(
      approvalFor(trail, HEAD, 42, { approve: APPROVE, merge: MERGE }).kind,
    ).toBe("owner");
  });
});

describe("hasJudgeApproval", () => {
  it("is true only for a judge approval of this head by this login that is newer than every send-back", () => {
    const approved = trailOf(
      [review({ submittedAt: AT.approveLate })],
      [comment()],
    );
    expect(hasJudgeApproval(approved, HEAD, "kore-judge")).toBe(true);
  });

  it("is false when the judge's approval predates a send-back of this head, so judge approve posts a new one", () => {
    const stale = trailOf(
      [review({ submittedAt: AT.approveEarly })],
      [comment()],
    );
    expect(hasJudgeApproval(stale, HEAD, "kore-judge")).toBe(false);
  });

  it("is false for another login's approval, even one that is newer", () => {
    const other = trailOf([
      review({ login: "someone", submittedAt: AT.approveLate }),
    ]);
    expect(hasJudgeApproval(other, HEAD, "kore-judge")).toBe(false);
  });
});
