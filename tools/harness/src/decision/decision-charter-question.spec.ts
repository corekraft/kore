import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { makeDecision, type DecisionPorts } from "./decision.js";

vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));

const INPUT = {
  issue: "3272",
  category: "proof-order",
  question: "Which proof comes first?",
  decision: "The admission proof.",
};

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
