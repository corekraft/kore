import { describe, expect, it } from "vitest";
import {
  hasJudgeApproval,
  judgeApprovedAfter,
  type Trail,
} from "./verdict-trail.js";

const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const OLD = "0123456789abcdef0123456789abcdef01234567";
const SENT = "2026-01-02T04:00:00Z";
const EARLY = "2026-01-02T03:00:00Z";
const LATE = "2026-01-02T05:00:00Z";

const judge = (at: string, commit = HEAD, login = "kore-judge") => ({
  kind: "judge" as const,
  login,
  commit,
  at,
});

const trailWith = (
  approvals: Trail["approvals"],
  sendBacks: Trail["sendBacks"] = [],
): Trail => ({ approvals, sendBacks });

const sentBack = (at: string) => ({
  head: HEAD,
  reason: "the diff is empty",
  login: "kore-judge",
  at,
});

describe("hasJudgeApproval", () => {
  it("is true for a judge approval of this head by this login that is newer than every send-back", () => {
    const trail = trailWith([judge(LATE)], [sentBack(SENT)]);
    expect(hasJudgeApproval(trail, HEAD, "kore-judge")).toBe(true);
  });

  it("is false when the judge's approval predates a send-back of this head, so judge approve posts a new one", () => {
    const trail = trailWith([judge(EARLY)], [sentBack(SENT)]);
    expect(hasJudgeApproval(trail, HEAD, "kore-judge")).toBe(false);
  });

  it("is false for another login's approval, even one that is newer", () => {
    const trail = trailWith([judge(LATE, HEAD, "someone")]);
    expect(hasJudgeApproval(trail, HEAD, "kore-judge")).toBe(false);
  });

  it("is false for an owner approval, which is not a judge approval", () => {
    const owner = {
      kind: "owner" as const,
      login: "junners",
      commit: HEAD,
      at: LATE,
    };
    expect(hasJudgeApproval(trailWith([owner]), HEAD, "junners")).toBe(false);
  });
});

describe("judgeApprovedAfter", () => {
  it("is true when a judge approval of the head is strictly newer than the send-back time", () => {
    expect(judgeApprovedAfter(trailWith([judge(LATE)]), HEAD, SENT)).toBe(true);
  });

  it("is false when the judge approval is not strictly newer than the send-back time", () => {
    expect(judgeApprovedAfter(trailWith([judge(EARLY)]), HEAD, SENT)).toBe(
      false,
    );
    expect(judgeApprovedAfter(trailWith([judge(SENT)]), HEAD, SENT)).toBe(
      false,
    );
  });

  it("is false with no send-back time, so nothing newer is claimed", () => {
    expect(judgeApprovedAfter(trailWith([judge(LATE)]), HEAD, undefined)).toBe(
      false,
    );
  });

  it("is false for a judge approval of another head", () => {
    expect(judgeApprovedAfter(trailWith([judge(LATE, OLD)]), HEAD, SENT)).toBe(
      false,
    );
  });

  it("ignores an owner approval, since only a judge approval clears the judge's own send-back", () => {
    const owner = {
      kind: "owner" as const,
      login: "junners",
      commit: HEAD,
      at: LATE,
    };
    expect(judgeApprovedAfter(trailWith([owner]), HEAD, SENT)).toBe(false);
  });
});
