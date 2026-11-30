import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { askOwner } from "./ask.js";
import {
  BRIEF,
  COMMENT,
  INPUT,
  REFUSAL,
  RESEARCH_REFUSAL,
  TARGET,
  ports,
} from "./ask-support.js";
import { outsideProductRefusal } from "./ask-outside.js";
import { researchRefusal } from "./ask-research.js";
import { classify } from "./classify.js";
import { reservedCategory } from "./reserved.js";

// askOwner with decision-research-first on, when the brief has no research: the question is refused, and
// nothing is labelled, posted or recorded. Every collaborator is a mock (ADR 0098); DecisionError stays real.

vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));
vi.mock("./decision.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision.js")>()),
  makeDecision: vi.fn(),
}));
vi.mock("./reserved.js", () => ({ reservedCategory: vi.fn() }));
vi.mock("./classify.js", () => ({ classify: vi.fn() }));
vi.mock("./ask-outside.js", () => ({
  outsideProductRefusal: vi.fn(),
  counterArgumentsOf: vi.fn(),
}));
vi.mock("./ask-research.js", () => ({
  researchRefusal: vi.fn(),
  triedQuoteOf: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(reservedCategory).mockReturnValue(undefined);
  vi.mocked(classify).mockReturnValue({
    route: "owner",
    signal: "reserved-category",
  });
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED QUESTION" });
  vi.mocked(researchRefusal).mockReturnValue(undefined);
  vi.mocked(outsideProductRefusal).mockReturnValue(undefined);
});

describe("askOwner refuses a brief with no research while decision-research-first is on", () => {
  it("refuses with the send-back reason, labelling and posting nothing and recording no route", async () => {
    vi.mocked(researchRefusal).mockReturnValue(RESEARCH_REFUSAL);
    const p = ports({ researchFirstOn: vi.fn(() => Promise.resolve(true)) });

    await expect(askOwner(p, INPUT)).rejects.toThrow(
      "send it back to the researcher:",
    );
    await expect(askOwner(p, INPUT)).rejects.toThrow(RESEARCH_REFUSAL);

    expect(p.read).toHaveBeenCalledWith(TARGET);
    expect(p.label).not.toHaveBeenCalled();
    expect(p.post).not.toHaveBeenCalled();
    expect(p.record).not.toHaveBeenCalled();
    expect(signedBody).not.toHaveBeenCalled();
  });

  it("checks the brief the read returns, for the brief's number", async () => {
    vi.mocked(researchRefusal).mockReturnValue(RESEARCH_REFUSAL);
    const p = ports({ researchFirstOn: vi.fn(() => Promise.resolve(true)) });

    await expect(askOwner(p, INPUT)).rejects.toThrow(RESEARCH_REFUSAL);

    expect(researchRefusal).toHaveBeenCalledWith(BRIEF, 878);
  });

  it("refuses on the research check before the outside-product check runs", async () => {
    vi.mocked(researchRefusal).mockReturnValue(RESEARCH_REFUSAL);
    vi.mocked(outsideProductRefusal).mockReturnValue(REFUSAL);
    const p = ports({
      researchFirstOn: vi.fn(() => Promise.resolve(true)),
      outsideProductOn: vi.fn(() => Promise.resolve(true)),
    });

    await expect(askOwner(p, INPUT)).rejects.toThrow(RESEARCH_REFUSAL);

    expect(outsideProductRefusal).not.toHaveBeenCalled();
    expect(p.label).not.toHaveBeenCalled();
    expect(p.post).not.toHaveBeenCalled();
  });

  it("posts and labels a brief the research check passes", async () => {
    const p = ports({ researchFirstOn: vi.fn(() => Promise.resolve(true)) });

    const asked = await askOwner(p, INPUT);

    expect(p.label).toHaveBeenCalledWith(TARGET, "needs-info");
    expect(p.post).toHaveBeenCalledWith(TARGET, "SIGNED QUESTION");
    expect(asked.commentUrl).toBe(COMMENT);
  });
});
