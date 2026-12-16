import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSender, withoutSender } from "../sender/index.js";
import { sendBackHead, sendBackReason } from "./send-back.js";
import {
  approvedHead,
  gateFor,
  hasJudgeApproval,
  readTrail,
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
const OWNER = "junners";
const APPROVED_AT = "2026-01-02T03:00:00Z";
const JUDGE_BODY = "SIGNED judge approve";
const RERUN = { merge: "harness judge merge 42" };

const account = (login: string, type: string | undefined) => ({ login, type });

const approve = (author: unknown, body = JUDGE_BODY) => ({
  author,
  state: "APPROVED",
  body,
  commit: { oid: HEAD },
  submittedAt: APPROVED_AT,
});

const SENT_BODY = `Sent back by the judge: the diff is empty\n\nhead ${HEAD}`;
const SENT_AT = "2026-01-02T04:00:00Z";

const sendBack = (author: unknown) => ({
  author,
  body: SENT_BODY,
  createdAt: SENT_AT,
});

const trailFrom = (reviews: unknown[], comments: unknown[] = []) =>
  readTrail(JSON.stringify({ reviews, comments }), 42, OWNER);

beforeEach(() => {
  vi.mocked(readSender).mockImplementation((body) =>
    body === JUDGE_BODY ? { command: "judge approve" } : undefined,
  );
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(sendBackReason).mockReturnValue("the diff is empty");
  vi.mocked(sendBackHead).mockReturnValue(HEAD);
});

describe("readTrail counts a judge verdict only from the Bot account kore-judge", () => {
  it("counts a judge approve from a Bot account named kore-judge", () => {
    expect(
      trailFrom([approve(account("kore-judge", "Bot"))]).approvals,
    ).toEqual([
      { kind: "judge", login: "kore-judge", commit: HEAD, at: APPROVED_AT },
    ]);
  });

  it("does not count a judge approve from a User account named kore-judge", () => {
    expect(
      trailFrom([approve(account("kore-judge", "User"))]).approvals,
    ).toEqual([]);
  });

  it("counts a send-back from a Bot account named kore-judge", () => {
    expect(
      trailFrom([], [sendBack(account("kore-judge", "Bot"))]).sendBacks,
    ).toHaveLength(1);
  });

  it("does not count a send-back from a User account named kore-judge", () => {
    expect(
      trailFrom([], [sendBack(account("kore-judge", "User"))]).sendBacks,
    ).toEqual([]);
  });

  it("does not count a judge approve from a kore-judge account whose type is missing", () => {
    expect(trailFrom([approve({ login: "kore-judge" })]).approvals).toEqual([]);
  });

  it("does not count a review or comment that carries no author data", () => {
    const trail = trailFrom(
      [approve(undefined)],
      [{ body: SENT_BODY, createdAt: SENT_AT }],
    );
    expect(trail.approvals).toEqual([]);
    expect(trail.sendBacks).toEqual([]);
  });
});

describe("readTrail counts an owner verdict only from a User account", () => {
  it("counts an owner approval from a User account named as the owner", () => {
    const owned = approve(account(OWNER, "User"), "");
    expect(trailFrom([owned]).approvals).toEqual([
      { kind: "owner", login: OWNER, commit: HEAD, at: APPROVED_AT },
    ]);
  });

  it("does not count an owner approval from a Bot account named as the owner", () => {
    const owned = approve(account(OWNER, "Bot"), "");
    expect(trailFrom([owned]).approvals).toEqual([]);
  });

  it("does not count a send-back from a Bot account named as the owner", () => {
    expect(trailFrom([], [sendBack(account(OWNER, "Bot"))]).sendBacks).toEqual(
      [],
    );
  });
});

describe("the gates count only the Bot account kore-judge", () => {
  const asUser = () => trailFrom([approve(account("kore-judge", "User"))]);
  const asBot = () => trailFrom([approve(account("kore-judge", "Bot"))]);

  it("gateFor refuses a head approved only by a User account named kore-judge", () => {
    expect(gateFor(asUser(), HEAD, 42, RERUN).ok).toBe(false);
  });

  it("gateFor passes a head approved by the Bot account kore-judge", () => {
    expect(gateFor(asBot(), HEAD, 42, RERUN).ok).toBe(true);
  });

  it("approvedHead is false for a head approved only by a User account named kore-judge", () => {
    expect(approvedHead(asUser(), HEAD)).toBe(false);
  });

  it("approvedHead is true for a head approved by the Bot account kore-judge", () => {
    expect(approvedHead(asBot(), HEAD)).toBe(true);
  });

  it("hasJudgeApproval is false for a User account named kore-judge", () => {
    expect(hasJudgeApproval(asUser(), HEAD, "kore-judge")).toBe(false);
  });

  it("hasJudgeApproval is true for the Bot account kore-judge", () => {
    expect(hasJudgeApproval(asBot(), HEAD, "kore-judge")).toBe(true);
  });
});
