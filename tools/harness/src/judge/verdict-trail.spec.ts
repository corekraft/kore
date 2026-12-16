import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "./errors.js";
import { readSender, withoutSender } from "../sender/index.js";
import { sendBackHead, sendBackReason } from "./send-back.js";
import {
  approvalFor,
  approvalText,
  readTrail,
  type Trail,
} from "./verdict-trail.js";

vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
  withoutSender: vi.fn(),
}));
vi.mock("./send-back.js", () => ({
  sendBackHead: vi.fn(),
  sendBackReason: vi.fn(),
}));
vi.mock("./verdict-trail-carry.js", () => ({ carriedTrail: vi.fn() }));

const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const OLD = "0123456789abcdef0123456789abcdef01234567";
const OWNER = "junners";
const MERGE = "harness judge merge 42";
const AT = {
  approveEarly: "2026-01-02T03:00:00Z",
  sendBack: "2026-01-02T04:00:00Z",
  approveLate: "2026-01-02T05:00:00Z",
};

const JUDGE_BODY = "SIGNED judge approve";
const SEND_BACK_BODY =
  "SIGNED judge send-back\nSent back by the judge: the diff is empty\n\nhead ";

function fakeSender(): void {
  vi.mocked(readSender).mockImplementation((body) => {
    const first = body.split("\n", 1)[0] ?? "";
    return first.startsWith("SIGNED ")
      ? { command: first.slice("SIGNED ".length) }
      : undefined;
  });
  vi.mocked(withoutSender).mockImplementation((body) =>
    body.startsWith("SIGNED ") ? body.slice(body.indexOf("\n") + 1) : body,
  );
  vi.mocked(sendBackReason).mockImplementation((body) =>
    body.startsWith("Sent back by the judge: ")
      ? body
          .slice("Sent back by the judge: ".length)
          .replace(/\n\nhead \S+$/, "")
      : undefined,
  );
  vi.mocked(sendBackHead).mockImplementation((body) =>
    body.startsWith("Sent back by the judge: ")
      ? /\n\nhead (\S+)$/.exec(body)?.[1]
      : undefined,
  );
}

beforeEach(fakeSender);

interface ReviewOver {
  login?: string;
  type?: string;
  state?: string;
  body?: string | null;
  oid?: string;
  submittedAt?: string;
}

interface CommentOver {
  login?: string;
  type?: string;
  body?: string;
  createdAt?: string;
}

const accountOf = (login: string | undefined, type: string | undefined) => ({
  login: login ?? "kore-judge",
  type: type ?? (login === OWNER ? "User" : "Bot"),
});

const review = (over: ReviewOver = {}) => ({
  author: accountOf(over.login, over.type),
  state: over.state ?? "APPROVED",
  body: over.body === undefined ? JUDGE_BODY : over.body,
  commit: { oid: over.oid ?? HEAD },
  submittedAt: over.submittedAt ?? AT.approveEarly,
});

const comment = (over: CommentOver = {}) => ({
  author: accountOf(over.login, over.type),
  body: over.body ?? `${SEND_BACK_BODY}${HEAD}`,
  createdAt: over.createdAt ?? AT.sendBack,
});

const json = (reviews: unknown[], comments: unknown[] = []) =>
  JSON.stringify({ reviews, comments });

const trailOf_ = (reviews: unknown[], comments: unknown[] = []): Trail =>
  readTrail(json(reviews, comments), 42, OWNER);

const RERUN = { merge: MERGE };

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
    const agent = review({ login: OWNER, body: "SIGNED judge send-back" });
    expect(readTrail(json([agent]), 42, OWNER).approvals).toEqual([]);
  });

  it("counts a judge approve from the judge account, under its App login", () => {
    expect(
      readTrail(json([review({ login: "kore-judge[bot]" })]), 42, OWNER)
        .approvals,
    ).toEqual([
      { kind: "judge", login: "kore-judge", commit: HEAD, at: AT.approveEarly },
    ]);
  });

  it("does not count a judge approve signed by a login that is neither the judge account nor the owner", () => {
    expect(
      readTrail(json([review({ login: "someone" })]), 42, OWNER).approvals,
    ).toEqual([]);
  });

  it("does not count a send-back from a login that is neither the judge account nor the owner", () => {
    expect(
      readTrail(json([], [comment({ login: "someone" })]), 42, OWNER).sendBacks,
    ).toEqual([]);
  });

  it("counts a send-back from the owner", () => {
    expect(
      readTrail(json([], [comment({ login: OWNER })]), 42, OWNER).sendBacks,
    ).toHaveLength(1);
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
      "a comment has no time",
      json([], [{ ...comment(), createdAt: undefined }]),
    ],
  ])("refuses an unreadable verdict list when %s", (_name, stdout) => {
    expect(() => readTrail(stdout, 42, OWNER)).toThrow(JudgeError);
    expect(() => readTrail(stdout, 42, OWNER)).toThrow(/unreadable/);
  });
});

describe("readTrail skips an approval it cannot place", () => {
  it("does not count an approval with no commit or no submit time, and refuses nothing for it", () => {
    const stdout = json([
      { ...review(), commit: undefined },
      { ...review(), submittedAt: undefined },
    ]);
    expect(readTrail(stdout, 42, OWNER).approvals).toEqual([]);
  });
});

describe("approvalFor: a send-back then a merge attempt", () => {
  it("refuses a head the judge sent back with no approval after it, naming the send-back", () => {
    const trail = trailOf_([], [comment()]);
    expect(() => approvalFor(trail, HEAD, 42, RERUN)).toThrow(
      `PR #42 was not merged: the judge sent head abc1234 back on ${AT.sendBack} with the reason "the diff is empty", and no approval of that head is newer than it. The judge must judge the head again, and approve it only if it passes; then rerun \`${MERGE}\`.`,
    );
  });

  it("refuses a head approved before the judge sent it back", () => {
    const trail = trailOf_(
      [review({ submittedAt: AT.approveEarly })],
      [comment()],
    );
    expect(() => approvalFor(trail, HEAD, 42, RERUN)).toThrow(
      /sent head abc1234 back on 2026-01-02T04:00:00Z/,
    );
  });

  it("names the earlier head the judge sent back when the send-back carried to this head", () => {
    const trail: Trail = {
      approvals: [],
      sendBacks: [
        {
          head: HEAD,
          reason: "the diff is empty",
          login: "kore-judge",
          at: AT.sendBack,
          carriedFrom: OLD,
        },
      ],
    };
    expect(() => approvalFor(trail, HEAD, 42, RERUN)).toThrow(
      `PR #42 was not merged: the judge sent head 0123456 back on ${AT.sendBack} with the reason "the diff is empty", carried to head abc1234, and no approval of that head is newer than it. The judge must judge the head again, and approve it only if it passes; then rerun \`${MERGE}\`.`,
    );
  });

  it("refuses a send-back made at the same second as the approval, since the order is unknown", () => {
    const trail = trailOf_(
      [review({ submittedAt: AT.sendBack })],
      [comment({ createdAt: AT.sendBack })],
    );
    expect(() => approvalFor(trail, HEAD, 42, RERUN)).toThrow(JudgeError);
  });
});

describe("approvalFor: a send-back then an approval of the same head", () => {
  it("merges on the judge approval newer than the send-back, and says which it is", () => {
    const trail = trailOf_(
      [review({ submittedAt: AT.approveLate })],
      [comment({ createdAt: AT.sendBack })],
    );
    const approval = approvalFor(trail, HEAD, 42, RERUN);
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
    const trail = trailOf_(
      [review({ login: OWNER, body: "", submittedAt: AT.approveLate })],
      [comment({ createdAt: AT.sendBack })],
    );
    expect(approvalText(approvalFor(trail, HEAD, 42, RERUN))).toBe(
      `the owner approval by junners at ${AT.approveLate}`,
    );
  });

  it("does not let an approval of an older head clear a send-back of this head", () => {
    const trail = trailOf_(
      [review({ oid: OLD, submittedAt: AT.approveLate })],
      [comment({ createdAt: AT.sendBack })],
    );
    expect(() => approvalFor(trail, HEAD, 42, RERUN)).toThrow(
      /sent head abc1234 back/,
    );
  });

  it("does not let a send-back of an older head block the approval of this head", () => {
    const older = `SIGNED judge send-back\nSent back by the judge: old reason\n\nhead ${OLD}`;
    const trail = trailOf_(
      [review({ submittedAt: AT.approveLate })],
      [comment({ body: older, createdAt: AT.sendBack })],
    );
    expect(approvalFor(trail, HEAD, 42, RERUN).at).toBe(AT.approveLate);
  });
});

describe("approvalFor: a head with no approval", () => {
  it("refuses a head with no judge or owner approval, and says the judge must judge and approve it", () => {
    expect(() => approvalFor(trailOf_([]), HEAD, 42, RERUN)).toThrow(
      `PR #42 was not merged: head abc1234 has no judge approval and no owner approval. The judge must judge the head, and approve it only if it passes; then rerun \`${MERGE}\`.`,
    );
  });

  it("refuses a head that only an approval of an older head covers", () => {
    expect(() =>
      approvalFor(trailOf_([review({ oid: OLD })]), HEAD, 42, RERUN),
    ).toThrow(/has no judge approval and no owner approval/);
  });

  it("refuses a head approved only by a login that is neither the judge nor the owner", () => {
    expect(() =>
      approvalFor(
        trailOf_([review({ login: "someone", body: "" })]),
        HEAD,
        42,
        RERUN,
      ),
    ).toThrow(/has no judge approval and no owner approval/);
  });

  it("merges on the newest approval when several stand", () => {
    const trail = trailOf_([
      review({ submittedAt: AT.approveEarly }),
      review({ login: OWNER, body: "", submittedAt: AT.approveLate }),
    ]);
    expect(approvalFor(trail, HEAD, 42, RERUN).kind).toBe("owner");
  });
});
