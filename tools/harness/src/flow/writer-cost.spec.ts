import { describe, expect, it } from "vitest";
import {
  HAIKU,
  NO_JUDGE,
  NO_ORCHESTRATE,
  OPTIONS,
  RELAUNCH_LIMIT,
  SONNET,
  WINDOW,
  ZERO_TIER,
  ZERO_TIERS,
  event,
  launch,
  mergedAt,
  writerUsage,
} from "./writer-cost-support.js";
import { writerCost } from "./writer-cost.js";

const PRICED_EVENTS = [
  launch(100, "a-writer", "w1:p1", HAIKU),
  writerUsage(1100, "a-writer", "w1:p1", 40),
  writerUsage(1500, "a-writer", "w1:p1", 100),
  launch(150, "b-writer", "w1:p2", SONNET),
  writerUsage(1200, "b-writer", "w1:p2", 10),
  launch(1450, "a2-writer", "w1:p3", HAIKU),
  writerUsage(1460, "a2-writer", "w1:p3", 30),
  event(1300, "token.usage", {
    session: "main-s",
    tokens: 25,
    source: "claude",
  }),
  ...mergedAt(1400, 1500, 1600, 1700, 1800),
];

const PRICED_CURRENT = {
  status: "ok",
  merged: 5,
  unjoinable: 5,
  relaunchLimit: RELAUNCH_LIMIT,
  orchestrate: {
    ...NO_ORCHESTRATE,
    weightedTokens: 1000,
    basis: "assumed model",
    assumedTokens: 25,
    dollars: 0.0001,
    dollarsPerMergedChange: 0,
  },
  judge: NO_JUDGE,
  unmergedWriterSessions: 0,
  tiers: {
    ...ZERO_TIERS,
    "claude-haiku-5-5": {
      ...ZERO_TIER,
      sessions: 2,
      weightedTokens: 130,
      followUpsPerSession: 0,
    },
    "claude-sonnet-5-5": {
      ...ZERO_TIER,
      sessions: 1,
      weightedTokens: 200,
      followUpsPerSession: 0,
    },
  },
};

describe("writer cost: tokens priced by launch tier", () => {
  it("prices each writer's window tokens by its launch tier, counting a respawn and the main session's tokens", () => {
    const r = writerCost(PRICED_EVENTS, WINDOW, OPTIONS);

    expect(r).toEqual({
      pricesAsOf: "2026-11-17",
      trailingDays: 7,
      minMergedChanges: 5,
      current: PRICED_CURRENT,
      trailingAverage: {
        status: "insufficient merged changes",
        merged: 0,
        needed: 5,
      },
    });
  });
});

describe("writer cost: the superseded perMergedChange is gone (#1011)", () => {
  it("leaves perMergedChange out of each tier and the orchestrate figure, and keeps the per-tier figures", () => {
    const current = writerCost(PRICED_EVENTS, WINDOW, OPTIONS).current;

    expect(current).toMatchObject({ status: "ok" });
    if (current.status !== "ok") {
      throw new Error("expected an ok writer cost figure");
    }
    expect(current.orchestrate).not.toHaveProperty("perMergedChange");
    const haiku = current.tiers["claude-haiku-5-5"];
    expect(haiku).toBeDefined();
    expect(haiku).not.toHaveProperty("perMergedChange");
    expect(haiku).toMatchObject({
      perMergedChangeByTier: null,
      mergedChanges: 0,
    });
  });
});

const FOLLOW_UP_EVENTS = [
  launch(1100, "a-writer", "w1:p1", HAIKU),
  launch(1150, "b-writer", "w1:p2", SONNET),
  event(1250, "session.send", { pane: "w1:p1", senderRole: "judge" }),
  event(1260, "session.send", { pane: "w1:p1" }),
  event(1270, "session.send", { pane: "w1:p2" }),
  event(1280, "session.send", { pane: "w1:p9" }),
  event(500, "session.send", { pane: "w1:p1" }),
  event(1350, "session.result", { agent: "a-writer", result: "blocked" }),
  event(1360, "session.result", { agent: "b-writer", result: "done" }),
  ...mergedAt(1400, 1500, 1600, 1700, 1800),
];

describe("writer cost: follow-ups and blocked share beside price", () => {
  it("reports follow-ups per writer session and the blocked share beside each tier's price", () => {
    const r = writerCost(FOLLOW_UP_EVENTS, WINDOW, OPTIONS);

    expect(r.current).toEqual({
      status: "ok",
      merged: 5,
      unjoinable: 5,
      relaunchLimit: RELAUNCH_LIMIT,
      orchestrate: NO_ORCHESTRATE,
      judge: NO_JUDGE,
      unmergedWriterSessions: 0,
      tiers: {
        ...ZERO_TIERS,
        "claude-haiku-5-5": {
          ...ZERO_TIER,
          sessions: 1,
          followUpsPerSession: 2,
          finished: 1,
          blocked: 1,
          blockedShare: 1,
        },
        "claude-sonnet-5-5": {
          ...ZERO_TIER,
          sessions: 1,
          followUpsPerSession: 1,
          finished: 1,
          blocked: 0,
          blockedShare: 0,
        },
      },
    });
  });
});

describe("writer cost: what is left out", () => {
  it("leaves a writer on a model the price table does not know out of every tier, not counted as a zero", () => {
    const r = writerCost(
      [
        launch(100, "c-writer", "w1:p3", "claude-mystery-1"),
        writerUsage(1100, "c-writer", "w1:p3", 500),
        ...mergedAt(1400, 1500, 1600, 1700, 1800),
      ],
      WINDOW,
      OPTIONS,
    );

    expect(r.current).toEqual({
      status: "ok",
      merged: 5,
      unjoinable: 5,
      relaunchLimit: RELAUNCH_LIMIT,
      orchestrate: NO_ORCHESTRATE,
      judge: NO_JUDGE,
      unmergedWriterSessions: 0,
      tiers: ZERO_TIERS,
    });
  });
});

describe("writer cost: a thin window", () => {
  it("reads no tier figure below the minimum merged changes, so a thin window is never read", () => {
    const r = writerCost(
      [
        launch(100, "a-writer", "w1:p1", HAIKU),
        writerUsage(1100, "a-writer", "w1:p1", 40),
        ...mergedAt(1400, 1500, 1600, 1700),
      ],
      WINDOW,
      OPTIONS,
    );

    expect(r.current).toEqual({
      status: "insufficient merged changes",
      merged: 4,
      needed: 5,
    });
  });
});
