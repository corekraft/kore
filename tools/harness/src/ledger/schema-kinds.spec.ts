import { describe, expect, it } from "vitest";
import {
  KINDS,
  LABEL_KINDS,
  NUMBER_KINDS,
  POLLER_KINDS,
} from "./schema-kinds.js";

describe("the ledger event kinds", () => {
  it("lists each kind once, so a kind added twice is caught", () => {
    expect(new Set(KINDS).size).toBe(KINDS.length);
  });

  it("lists owner.asked, the event a session writes each time it puts a question to the owner (#859)", () => {
    expect(KINDS).toContain("owner.asked");
  });

  it("lists decision.digest, the owner digest's record of when it was posted, and decision.blocking, the tick's mark on an idea whose owner question blocks it (ADR 0120, #878)", () => {
    expect(KINDS).toEqual(
      expect.arrayContaining(["decision.digest", "decision.blocking"]),
    );
  });

  it("lists issue.unlabelled, the poll's record of a label removal from an issue", () => {
    expect(KINDS).toContain("issue.unlabelled");
  });

  it("lists issue.reopened as a poller-only number kind, so ledger record refuses it and the poll records it by issue number", () => {
    expect(KINDS).toContain("issue.reopened");
    expect(POLLER_KINDS).toContain("issue.reopened");
    expect(NUMBER_KINDS).toContain("issue.reopened");
  });

  it("lists flag.retired, the event flag retire writes when it removes a soaked feature flag (ADR 0149)", () => {
    expect(KINDS).toContain("flag.retired");
  });

  it("lists flag.activation-pending with a label, the record of a merge-run's activation that waits for its outcome", () => {
    expect(KINDS).toContain("flag.activation-pending");
    expect(LABEL_KINDS).toContain("flag.activation-pending");
  });

  it("lists flag.stage-changed with a label, the event a flag stage change writes once for its change row", () => {
    expect(KINDS).toContain("flag.stage-changed");
    expect(LABEL_KINDS).toContain("flag.stage-changed");
  });

  it("lists worktree.pruned, the record of a session worktree a prune removed, with its path, branch and commit (#2676)", () => {
    expect(KINDS).toContain("worktree.pruned");
  });

  it("still accepts the kinds older events were written with, and the review run's", () => {
    expect(KINDS).toEqual(
      expect.arrayContaining(["challenge.round", "send-back", "review.run"]),
    );
  });
});
