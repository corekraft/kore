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
const JUDGE_BODY = "SIGNED judge approve";
const RERUN = { merge: "harness judge merge 42" };

const approve = (author: unknown, body = JUDGE_BODY) => ({
  author,
  state: "APPROVED",
  body,
  commit: { oid: HEAD },
  submittedAt: "2026-01-02T03:00:00Z",
});

const trailFrom = (reviews: unknown[], comments: unknown[] = []) =>
  readTrail(JSON.stringify({ reviews, comments }), 42, "junners");

const sentBy = (login: string, type: string) => ({
  author: { login, type },
  body: `Sent back by the judge: the diff is empty\n\nhead ${HEAD}`,
  createdAt: "2026-01-02T04:00:00Z",
});

const judgeAs = (type: string) =>
  trailFrom([approve({ login: "kore-judge", type })]);

beforeEach(() => {
  vi.mocked(readSender).mockImplementation((body) =>
    body === JUDGE_BODY ? { command: "judge approve" } : undefined,
  );
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(sendBackReason).mockReturnValue("the diff is empty");
  vi.mocked(sendBackHead).mockReturnValue(HEAD);
});

describe("the trail and the gates count a judge verdict only from the Bot account", () => {
  it("does not count a judge approve from a User account named kore-judge", () => {
    expect(judgeAs("User").approvals).toEqual([]);
  });

  it("does not count a send-back from a User account named kore-judge", () => {
    expect(trailFrom([], [sentBy("kore-judge", "User")]).sendBacks).toEqual([]);
  });

  it("does not count a send-back from a Bot account named as the owner", () => {
    expect(trailFrom([], [sentBy("junners", "Bot")]).sendBacks).toEqual([]);
  });

  it("does not count a judge approve whose author has no type", () => {
    expect(trailFrom([approve({ login: "kore-judge" })]).approvals).toEqual([]);
  });

  it("does not count a review or comment that carries no author data", () => {
    const sent = { body: `head ${HEAD}`, createdAt: "2026-01-02T04:00:00Z" };
    const trail = trailFrom([approve(undefined)], [sent]);
    expect(trail.approvals).toEqual([]);
    expect(trail.sendBacks).toEqual([]);
  });

  it("gateFor refuses a head approved only by a User account named kore-judge", () => {
    expect(gateFor(judgeAs("User"), HEAD, 42, RERUN).ok).toBe(false);
  });

  it("approvedHead and hasJudgeApproval count the Bot account, not the User one", () => {
    expect(approvedHead(judgeAs("User"), HEAD)).toBe(false);
    expect(hasJudgeApproval(judgeAs("User"), HEAD, "kore-judge")).toBe(false);
    expect(approvedHead(judgeAs("Bot"), HEAD)).toBe(true);
    expect(hasJudgeApproval(judgeAs("Bot"), HEAD, "kore-judge")).toBe(true);
  });
});

describe("the trail counts an owner approval only from a User account", () => {
  it("does not count an owner approval from a Bot account named as the owner", () => {
    const owned = approve({ login: "junners", type: "Bot" }, "");
    expect(trailFrom([owned]).approvals).toEqual([]);
  });
});
