import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { askOwner } from "./ask.js";
import {
  COMMENT,
  ENV,
  INPUT,
  QUESTION_TEXT,
  TARGET,
  ports,
} from "./ask-support.js";
import { outsideProductRefusal } from "./ask-outside.js";
import { researchRefusal, triedQuoteOf } from "./ask-research.js";
import { classify } from "./classify.js";
import { reservedCategory } from "./reserved.js";

// askOwner with decision-research-first off: the research check never runs, and the question is labelled, posted
// and recorded exactly as on main. Every collaborator is a mock (ADR 0098).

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
});

describe("askOwner with decision-research-first off", () => {
  it("reads no brief for the research check and quotes no tried lines, and posts as on main", async () => {
    const p = ports({ researchFirstOn: vi.fn(() => Promise.resolve(false)) });

    const asked = await askOwner(p, INPUT);

    expect(researchRefusal).not.toHaveBeenCalled();
    expect(triedQuoteOf).not.toHaveBeenCalled();
    expect(p.read).not.toHaveBeenCalled();
    expect(signedBody).toHaveBeenCalledWith(ENV, "decision ask", QUESTION_TEXT);
    expect(p.label).toHaveBeenCalledWith(TARGET, "needs-info");
    expect(p.post).toHaveBeenCalledWith(TARGET, "SIGNED QUESTION");
    expect(p.record).toHaveBeenCalledWith({
      idea: "0008",
      label: "credentials",
      route: "owner",
      signal: "reserved-category",
      number: 878,
    });
    expect(asked.commentUrl).toBe(COMMENT);
  });

  it("posts a question on an issue with no research, as main does, when the flag is off", async () => {
    vi.mocked(researchRefusal).mockReturnValue(
      "send it back to the researcher",
    );
    const p = ports({ researchFirstOn: vi.fn(() => Promise.resolve(false)) });

    await askOwner(p, INPUT);

    expect(researchRefusal).not.toHaveBeenCalled();
    expect(p.label).toHaveBeenCalledWith(TARGET, "needs-info");
    expect(p.post).toHaveBeenCalledWith(TARGET, "SIGNED QUESTION");
    expect(outsideProductRefusal).not.toHaveBeenCalled();
  });
});
