import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { makeDecision, type DecisionPorts } from "./decision.js";
import { hardLimit, namesHardLimit } from "./hard-limits.js";
import { reservedCategory } from "./reserved.js";

vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));
vi.mock("./reserved.js", () => ({ reservedCategory: vi.fn() }));
vi.mock("./hard-limits.js", () => ({
  hardLimit: vi.fn(),
  namesHardLimit: vi.fn(),
}));

const HOLD_ALL_QUESTION = "May we act while hold all stands";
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
  vi.mocked(reservedCategory).mockReturnValue("flag-activation");
  vi.mocked(hardLimit).mockReturnValue(undefined);
  vi.mocked(namesHardLimit).mockReturnValue(false);
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED BODY" });
});

describe("makeDecision with the charter matcher on", () => {
  it("records a question the old reserved list holds when it names no hard limit", async () => {
    const p = ports();

    await makeDecision(p, INPUT);

    expect(p.post).toHaveBeenCalled();
  });

  it("refuses a question that names a hard limit, posting nothing", async () => {
    vi.mocked(hardLimit).mockReturnValue("destruction");
    const p = ports();

    await expect(makeDecision(p, INPUT)).rejects.toThrow(
      /ADR 0215 hard limit "destruction"/,
    );

    expect(p.post).not.toHaveBeenCalled();
  });

  it("refuses a question field that the hard limits name as charter, with the question in that field", async () => {
    vi.mocked(hardLimit).mockImplementation((text, isQuestion) =>
      text === HOLD_ALL_QUESTION && isQuestion ? "charter" : undefined,
    );
    const p = ports();

    await expect(
      makeDecision(p, { ...INPUT, question: HOLD_ALL_QUESTION }),
    ).rejects.toThrow(/hard limit "charter"/);

    expect(hardLimit).toHaveBeenCalledWith(HOLD_ALL_QUESTION, true);
    expect(p.post).not.toHaveBeenCalled();
  });

  it("refuses a hard-limit category even when its text matches nothing", async () => {
    vi.mocked(namesHardLimit).mockReturnValue(true);
    const p = ports();

    await expect(
      makeDecision(p, { ...INPUT, category: "charter" }),
    ).rejects.toThrow(/category "charter"/);

    expect(p.post).not.toHaveBeenCalled();
  });
});
