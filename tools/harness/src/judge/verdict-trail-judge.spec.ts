import { describe, expect, it } from "vitest";
import {
  approvedAfter,
  approvedHead,
  gateFor,
  hasJudgeApproval,
  sendBackStanding,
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

describe("approvedAfter", () => {
  it("is true when a judge approval of the head is strictly newer than the send-back time", () => {
    expect(approvedAfter(trailWith([judge(LATE)]), HEAD, SENT)).toBe(true);
  });

  it("is false when the judge approval is not strictly newer than the send-back time", () => {
    expect(approvedAfter(trailWith([judge(EARLY)]), HEAD, SENT)).toBe(false);
    expect(approvedAfter(trailWith([judge(SENT)]), HEAD, SENT)).toBe(false);
  });

  it("is false with no send-back time, so nothing newer is claimed", () => {
    expect(approvedAfter(trailWith([judge(LATE)]), HEAD, undefined)).toBe(
      false,
    );
  });

  it("is false for a judge approval of another head", () => {
    expect(approvedAfter(trailWith([judge(LATE, OLD)]), HEAD, SENT)).toBe(
      false,
    );
  });

  it("counts an owner approval newer than the send-back, since the owner may clear a send-back", () => {
    const owner = {
      kind: "owner" as const,
      login: "junners",
      commit: HEAD,
      at: LATE,
    };
    expect(approvedAfter(trailWith([owner]), HEAD, SENT)).toBe(true);
  });
});

describe("sendBackStanding", () => {
  it("is the send-back of this head that no approval of the head is newer than", () => {
    expect(sendBackStanding(trailWith([], [sentBack(SENT)]), HEAD)).toEqual(
      sentBack(SENT),
    );
  });

  it("is undefined once an approval of the head is strictly newer than the send-back", () => {
    const trail = trailWith([judge(LATE)], [sentBack(SENT)]);
    expect(sendBackStanding(trail, HEAD)).toBeUndefined();
  });

  it("still stands for an approval that is not newer than the send-back, since the gate refuses ties", () => {
    const trail = trailWith([judge(SENT)], [sentBack(SENT)]);
    expect(sendBackStanding(trail, HEAD)).toEqual(sentBack(SENT));
  });

  it("is undefined when no send-back of this head exists", () => {
    expect(sendBackStanding(trailWith([judge(LATE)]), HEAD)).toBeUndefined();
  });
});

describe("approvedHead", () => {
  it("is true for a head with an approval and no send-back that stands", () => {
    expect(approvedHead(trailWith([judge(LATE)], [sentBack(SENT)]), HEAD)).toBe(
      true,
    );
  });

  it("is false for a head whose send-back stands, however it was approved before", () => {
    expect(
      approvedHead(trailWith([judge(EARLY)], [sentBack(SENT)]), HEAD),
    ).toBe(false);
  });

  it("is false for a head with no approval", () => {
    expect(approvedHead(trailWith([]), HEAD)).toBe(false);
  });
});

describe("gateFor", () => {
  const RERUN = { merge: "harness judge merge 42" };

  it("passes with the approval it merges on when the head has one and no send-back stands", () => {
    const gate = gateFor(trailWith([judge(LATE)]), HEAD, 42, RERUN);
    expect(gate).toEqual({ ok: true, approval: judge(LATE) });
  });

  it("refuses a head whose send-back stands, and says the judge must judge the head again and approve it only if it passes", () => {
    const gate = gateFor(
      trailWith([judge(EARLY)], [sentBack(SENT)]),
      HEAD,
      42,
      RERUN,
    );
    expect(gate.ok).toBe(false);
    expect(gate.ok ? "" : gate.reason).toContain(
      "The judge must judge the head again, and approve it only if it passes",
    );
  });

  it("refuses a head with no approval, and says the judge must judge the head and approve it only if it passes", () => {
    const gate = gateFor(trailWith([]), HEAD, 42, RERUN);
    expect(gate.ok ? "" : gate.reason).toContain(
      "The judge must judge the head, and approve it only if it passes",
    );
  });

  it("never tells the writer to run judge approve, on either refusal", () => {
    const sent = gateFor(trailWith([], [sentBack(SENT)]), HEAD, 42, RERUN);
    const none = gateFor(trailWith([]), HEAD, 42, RERUN);
    for (const gate of [sent, none]) {
      expect(gate.ok ? "" : gate.reason).not.toMatch(/judge approve/);
    }
  });

  it("never tells the writer to have the owner approve the head", () => {
    const sent = gateFor(trailWith([], [sentBack(SENT)]), HEAD, 42, RERUN);
    const none = gateFor(trailWith([]), HEAD, 42, RERUN);
    for (const gate of [sent, none]) {
      expect(gate.ok ? "" : gate.reason).not.toMatch(/owner approve/);
    }
  });
});
