import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../src/sender/index.js";
import {
  makeDecision,
  matchedByParts,
  matchedParts,
  type DecisionPorts,
} from "../src/decision/index.js";

vi.mock("../src/sender/index.js", () => ({ signedBody: vi.fn() }));

const INPUT = {
  issue: "3272",
  category: "proof-order",
  question: "Which proof comes first?",
  decision: "The admission proof.",
};

const BRIEF = { question: "Which store?", recommendation: "A" };

function ports(): DecisionPorts {
  return {
    env: {},
    flagOn: vi.fn(() => Promise.resolve(true)),
    charterMatcherOn: vi.fn(() => Promise.resolve(true)),
    target: vi.fn(),
    issue: vi.fn(() =>
      Promise.resolve({ number: "3272", repo: "corekraft/kore" }),
    ),
    post: vi.fn(() => Promise.resolve("a comment URL")),
    record: vi.fn(() => Promise.resolve({ ok: true as const })),
  };
}

beforeEach(() => {
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED BODY" });
});

describe("the charter match with the taken-out phrases, read by the real hard limits", () => {
  it("takes a listed phrase out of the recommendation when the question ends with a question mark and has no phrase", () => {
    expect(
      matchedByParts(
        {
          question: "Which store?",
          other: ["Keep it while hold all stands"],
        },
        true,
      ),
    ).toBeUndefined();
  });

  it("keeps a listed phrase in the recommendation when the recommendation ends with a question mark, and names charter", () => {
    expect(
      matchedByParts(
        {
          question: "Which store?",
          other: ["Keep it while hold all stands?"],
        },
        true,
      ),
    ).toBe("charter");
  });

  it("keeps a listed phrase in one option when that option ends with a question mark, and names charter", () => {
    expect(
      matchedByParts(
        {
          question: "Which store?",
          other: ["Keep it", "B. Keep it while hold all stands?"],
        },
        true,
      ),
    ).toBe("charter");
  });

  it("takes a listed phrase out of the recommendation when one option ends with a question mark", () => {
    expect(
      matchedByParts(
        {
          question: "Which store?",
          other: ["Keep it while hold all stands", "B. Leave it?"],
        },
        true,
      ),
    ).toBeUndefined();
  });

  it("names charter for a two-item list whose first item has hold all, since a list item does not end the paragraph that has the question mark", () => {
    const body = [
      "### Options",
      "- The job runs while hold all stands.",
      "- May we end it?",
    ].join("\n");

    expect(matchedByParts(matchedParts(body, BRIEF, true), true)).toBe(
      "charter",
    );
  });
});

describe("makeDecision question text with the charter matcher on", () => {
  it("refuses a question with hold all and no question mark, since no phrase is taken out of it", async () => {
    const p = ports();

    await expect(
      makeDecision(p, {
        ...INPUT,
        question: "May we act while hold all stands",
      }),
    ).rejects.toThrow(/ADR 0215 hard limit "charter"/);

    expect(p.post).not.toHaveBeenCalled();
  });

  it("records a two-paragraph question whose statement paragraph loses its listed phrase", async () => {
    const p = ports();

    await makeDecision(p, {
      ...INPUT,
      question:
        "It asks for no paid service, so the team keeps the current plan.\n\nWhich proof should the admission check run first?",
    });

    expect(p.post).toHaveBeenCalled();
  });
});
