import { describe, expect, it, vi } from "vitest";
import { askOwner } from "./ask.js";
import { DecisionError } from "./decision.js";
import type { PageState } from "./page-gate.js";
import { COMMENT, INPUT, ports } from "./ask-support.js";

vi.mock("./classify.js", () => ({
  classify: vi.fn(() => ({ route: "owner", signal: "owner" })),
}));

const ASK = {
  category: INPUT.category,
  question: INPUT.question,
  action: INPUT.action,
  issue: "878",
};

function asked(page: PageState, gateOn: boolean) {
  const subject = ports({
    page: vi.fn(async () => page),
    pageGateOn: vi.fn(async () => gateOn),
  });
  return { subject, result: askOwner(subject, ASK) };
}

describe("decision ask with the owner page gate on", () => {
  it("refuses a missing page, posting nothing and adding no label", async () => {
    const { subject, result } = asked({ state: "missing" }, true);
    await expect(result).rejects.toThrow(DecisionError);
    await expect(result).rejects.toThrow("#2054");
    await expect(result).rejects.toThrow("harness decision page publish");
    expect(subject.post).not.toHaveBeenCalled();
    expect(subject.label).not.toHaveBeenCalled();
  });

  it("refuses a stale page, since the question changed after the page", async () => {
    const { subject, result } = asked({ state: "stale" }, true);
    await expect(result).rejects.toThrow("stale");
    expect(subject.post).not.toHaveBeenCalled();
  });

  it("refuses an unknown state, naming its cause, since the gate fails closed", async () => {
    const { subject, result } = asked(
      { state: "unknown", cause: "gh failed" },
      true,
    );
    await expect(result).rejects.toThrow("gh failed");
    expect(subject.post).not.toHaveBeenCalled();
  });

  it("posts the question when the page is current", async () => {
    const { subject, result } = asked({ state: "current" }, true);
    await expect(result).resolves.toMatchObject({ commentUrl: COMMENT });
    expect(subject.post).toHaveBeenCalledTimes(1);
  });
});

describe("decision ask with the owner page gate off", () => {
  it("reads the page but still posts a question whose page is missing, since the gate only reports", async () => {
    const { subject, result } = asked({ state: "missing" }, false);
    await expect(result).resolves.toMatchObject({ commentUrl: COMMENT });
    expect(subject.page).toHaveBeenCalledTimes(1);
    expect(subject.post).toHaveBeenCalledTimes(1);
  });
});

describe("decision ask without a page port", () => {
  it("posts the question as before, with no page read", async () => {
    const subject = ports();
    await expect(askOwner(subject, ASK)).resolves.toMatchObject({
      commentUrl: COMMENT,
    });
    expect(subject.post).toHaveBeenCalledTimes(1);
  });
});
