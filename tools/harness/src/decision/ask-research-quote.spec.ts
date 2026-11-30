import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { askOwner } from "./ask.js";
import {
  BRIEF,
  ENV,
  INPUT,
  OUTSIDE_QUOTE,
  TARGET,
  TRIED_BLOCK,
  TRIED_QUOTE,
  ports,
} from "./ask-support.js";
import { counterArgumentsOf, outsideProductRefusal } from "./ask-outside.js";
import { researchRefusal, triedQuoteOf } from "./ask-research.js";
import { classify } from "./classify.js";
import { reservedCategory } from "./reserved.js";

// askOwner with decision-research-first on and a researched brief: the comment quotes the five tried lines under
// "What was tried", before any counter-argument. Every collaborator is a mock (ADR 0098).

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
  vi.mocked(triedQuoteOf).mockReturnValue(TRIED_QUOTE);
  vi.mocked(outsideProductRefusal).mockReturnValue(undefined);
  vi.mocked(counterArgumentsOf).mockReturnValue([]);
});

describe("askOwner quotes what research tried on the question", () => {
  it("quotes the five tried lines under What was tried, between the proposed action and the answer line", async () => {
    const p = ports({ researchFirstOn: vi.fn(() => Promise.resolve(true)) });

    await askOwner(p, INPUT);

    expect(triedQuoteOf).toHaveBeenCalledWith(BRIEF);
    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "decision ask",
      `Question for the owner (credentials): Which token should the digest use?\n\nProposed action: Store the new token in the local overlay.\n\n${TRIED_BLOCK}\n\nAnswer with a plain comment on this issue.`,
    );
    expect(p.post).toHaveBeenCalledWith(TARGET, "SIGNED QUESTION");
  });

  it("puts the tried lines before the counter-arguments when both checks are on", async () => {
    vi.mocked(counterArgumentsOf).mockReturnValue([OUTSIDE_QUOTE]);
    const p = ports({
      researchFirstOn: vi.fn(() => Promise.resolve(true)),
      outsideProductOn: vi.fn(() => Promise.resolve(true)),
    });

    await askOwner(p, INPUT);

    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "decision ask",
      `Question for the owner (credentials): Which token should the digest use?\n\nProposed action: Store the new token in the local overlay.\n\n${TRIED_BLOCK}\n\nStrongest counter-argument from the outside-product verdict (challenger session challenger-outside, https://github.com/corekraft/kore/issues/878#issuecomment-2):\n> The token is shared with the release bot.\n\nAnswer with a plain comment on this issue.`,
    );
  });

  it("reads the brief once for both checks, not once per check", async () => {
    const p = ports({
      researchFirstOn: vi.fn(() => Promise.resolve(true)),
      outsideProductOn: vi.fn(() => Promise.resolve(true)),
    });

    await askOwner(p, INPUT);

    expect(p.read).toHaveBeenCalledTimes(1);
  });

  it("quotes no tried lines when the research check finds no brief to quote", async () => {
    vi.mocked(triedQuoteOf).mockReturnValue(undefined);
    const p = ports({ researchFirstOn: vi.fn(() => Promise.resolve(true)) });

    await askOwner(p, INPUT);

    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "decision ask",
      "Question for the owner (credentials): Which token should the digest use?\n\nProposed action: Store the new token in the local overlay.\n\nAnswer with a plain comment on this issue.",
    );
  });
});
