import { describe, expect, it, vi } from "vitest";
import { briefBody } from "./brief-body-support.js";
import { advisorTakesNoDefault } from "./no-default-advisor.js";
import { checkVerdictRoute } from "./verdict-route.js";
import { classify } from "./classify.js";
import { DecisionError, makeDecision, type DecisionPorts } from "./decision.js";
import { inboxItemOf, type OpenDecision } from "./inbox-route.js";
import { twoWayOf } from "./answer-route.js";

const QUESTION = "May we act while hold all stands";

function portsWithCharterOn(): DecisionPorts {
  return {
    env: {},
    flagOn: async () => true,
    charterMatcherOn: async () => true,
    target: vi.fn(),
    issue: vi.fn(),
    post: vi.fn(),
    record: vi.fn(),
  };
}

describe("a question field that names hold all, with the charter matcher on", () => {
  it("makeDecision refuses it and posts nothing", async () => {
    const ports = portsWithCharterOn();

    await expect(
      makeDecision(ports, {
        idea: "restore-drill",
        category: "proof-order",
        question: QUESTION,
        decision: "Act now.",
      }),
    ).rejects.toThrow(DecisionError);
    expect(ports.post).not.toHaveBeenCalled();
  });

  it("classify sends it to the owner", () => {
    const routed = classify({
      category: "proof-order",
      question: QUESTION,
      action: "Record the decision in the issue as written",
      charterOn: true,
    });

    expect(routed).toEqual({ route: "owner", signal: "matched" });
  });

  it("checkVerdictRoute gives a one-way door for the brief", () => {
    const door = checkVerdictRoute({
      briefBody: briefBody(QUESTION),
      issue: 1,
      author: "writer-session",
      verdicts: [],
      charterOn: true,
    });

    expect(door).toBe("one-way");
  });

  it("inboxItemOf routes the brief to the owner, one-way", () => {
    const decision: OpenDecision = {
      issue: 1,
      title: "Restore drill",
      opened: "2026-12-20T00:00:00Z",
      labels: [],
      body: briefBody(QUESTION),
      comments: [],
      unblocks: 0,
    };

    expect(inboxItemOf(decision, true, true)?.route).toBe("one-way");
  });

  it("twoWayOf does not make the brief two-way", () => {
    const two = twoWayOf(
      { issue: 1, body: briefBody(QUESTION), comments: [] },
      true,
      true,
    );

    expect(two).toBe(false);
  });

  it("advisorTakesNoDefault leaves the decision to the owner", () => {
    const takes = advisorTakesNoDefault({
      on: true,
      category: "product-scope",
      noDefault: true,
      parts: { question: QUESTION, other: "Option A" },
      screened: "Option A",
      zeroCostOn: false,
    });

    expect(takes).toBe(false);
  });
});
