import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSender, withoutSender } from "../sender/index.js";
import { sendBackHead, sendBackReason } from "./send-back.js";
import {
  approvalFor,
  approvalText,
  approvedHead,
  hasJudgeApproval,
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

beforeEach(() => {
  vi.mocked(readSender).mockImplementation((body) => {
    const first = body.split("\n", 1)[0] ?? "";
    return first.startsWith("SIGNED ")
      ? { command: first.slice("SIGNED ".length) }
      : undefined;
  });
  vi.mocked(withoutSender).mockImplementation((body) =>
    body.startsWith("SIGNED ") ? body.slice(body.indexOf("\n") + 1) : body,
  );
  vi.mocked(sendBackReason).mockReturnValue("the diff is empty");
  vi.mocked(sendBackHead).mockReturnValue(HEAD);
});

const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const OWNER = "junners";
const RERUN = { merge: "harness judge merge 42" };
const AT = {
  approve: "2026-01-02T03:00:00Z",
  sendBack: "2026-01-02T04:00:00Z",
  approveLate: "2026-01-02T05:00:00Z",
};
const JUDGE_BODY = "SIGNED judge approve";
const SEND_BACK_BODY = `SIGNED judge send-back\nSent back by the judge: the diff is empty\n\nhead ${HEAD}`;

interface Account {
  readonly login: string;
  readonly type: string;
}

const JUDGE_BOT: Account = { login: "kore-judge[bot]", type: "Bot" };
const JUDGE_USER: Account = { login: "kore-judge", type: "User" };

const review = (author: unknown, body = JUDGE_BODY, at = AT.approve) => ({
  author,
  state: "APPROVED",
  body,
  commit: { oid: HEAD },
  submittedAt: at,
});

const comment = (author: unknown, at = AT.sendBack) => ({
  author,
  body: SEND_BACK_BODY,
  createdAt: at,
});

const trailOf = (reviews: unknown[], comments: unknown[] = []): Trail =>
  readTrail(JSON.stringify({ reviews, comments }), 42, OWNER);

describe("readTrail counts a judge approval only from the judge App", () => {
  it("counts an APPROVED judge approve from the judge's Bot account", () => {
    expect(trailOf([review(JUDGE_BOT)]).approvals).toEqual([
      { kind: "judge", login: "kore-judge", commit: HEAD, at: AT.approve },
    ]);
  });

  it("does not count a judge approve from a User account named like the judge", () => {
    expect(trailOf([review(JUDGE_USER)]).approvals).toEqual([]);
  });

  it("does not count a send-back from a User account named like the judge", () => {
    expect(trailOf([], [comment(JUDGE_USER)]).sendBacks).toEqual([]);
  });

  it("does not count an owner approval from a Bot account named like the owner", () => {
    const bot = { login: OWNER, type: "Bot" };
    expect(trailOf([review(bot, "")]).approvals).toEqual([]);
  });

  it("counts an owner approval from the owner's User account", () => {
    const owner = { login: OWNER, type: "User" };
    expect(trailOf([review(owner, "")]).approvals).toEqual([
      { kind: "owner", login: OWNER, commit: HEAD, at: AT.approve },
    ]);
  });
});

describe("readTrail fails closed on an author it cannot place", () => {
  it("does not count a review whose author carries no type", () => {
    expect(trailOf([review({ login: "kore-judge" })]).approvals).toEqual([]);
  });

  it("does not count a comment whose author carries no type", () => {
    expect(trailOf([], [comment({ login: "kore-judge" })]).sendBacks).toEqual(
      [],
    );
  });

  it("does not count a review with a null author", () => {
    expect(trailOf([review(null)]).approvals).toEqual([]);
  });

  it("does not count a comment with a null author", () => {
    expect(trailOf([], [comment(null)]).sendBacks).toEqual([]);
  });

  it("does not count an owner approval whose author has an empty login", () => {
    const blank = { login: "", type: "User" };
    const stdout = JSON.stringify({
      reviews: [review(blank, "")],
      comments: [],
    });
    expect(readTrail(stdout, 42, "").approvals).toEqual([]);
  });
});

describe("the callers do not count a User account named like the judge", () => {
  it("refuses a head approved only by a User account named like the judge", () => {
    const trail = trailOf([review(JUDGE_USER)]);
    expect(() => approvalFor(trail, HEAD, 42, RERUN)).toThrow(
      /has no judge approval and no owner approval/,
    );
    expect(approvedHead(trail, HEAD)).toBe(false);
  });

  it("does not report the judge approved from a User account named like the judge", () => {
    expect(
      hasJudgeApproval(trailOf([review(JUDGE_USER)]), HEAD, "kore-judge"),
    ).toBe(false);
  });

  it("reports the judge approved from the judge's Bot account", () => {
    expect(
      hasJudgeApproval(trailOf([review(JUDGE_BOT)]), HEAD, "kore-judge"),
    ).toBe(true);
  });

  it("keeps a judge approval standing after a send-back from a User account named like the judge", () => {
    const trail = trailOf(
      [review(JUDGE_BOT, JUDGE_BODY, AT.approveLate)],
      [comment(JUDGE_USER)],
    );
    expect(approvalText(approvalFor(trail, HEAD, 42, RERUN))).toBe(
      `the judge approval by kore-judge at ${AT.approveLate}`,
    );
  });
});
