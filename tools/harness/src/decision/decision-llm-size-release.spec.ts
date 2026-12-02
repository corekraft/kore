import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { makeDecision, type DecisionPorts } from "./decision.js";
import { reservedCategory } from "./reserved.js";

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("./reserved.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./reserved.js")>()),
  reservedCategory: vi.fn(),
}));

const ENV = { KORE_ROLE: "advisor", KORE_AGENT: "advise-x" };
const INPUT = {
  idea: "0008",
  category: "naming",
  question: "Should a Haiku session be split past 100K tokens?",
  decision: "Split it at the owner's next review.",
};
const TARGET = { idea: "0008", number: "795", repo: "corekraft/kore" };
const COMMENT = "https://github.com/corekraft/kore/issues/795#c1";

function ports(overrides: Partial<DecisionPorts> = {}): DecisionPorts {
  return {
    env: ENV,
    flagOn: vi.fn(() => Promise.resolve(true)),
    target: vi.fn(() => Promise.resolve(TARGET)),
    issue: vi.fn(() =>
      Promise.resolve({ number: "1", repo: "corekraft/kore" }),
    ),
    post: vi.fn(() => Promise.resolve(COMMENT)),
    record: vi.fn(() => Promise.resolve({ ok: true as const })),
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(reservedCategory).mockReturnValue(undefined);
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED BODY" });
});

describe("makeDecision and the ADR 0206 release", () => {
  it("checks the reserved list without the release when no reader is given, as today", async () => {
    await makeDecision(ports(), INPUT);
    expect(reservedCategory).toHaveBeenCalledWith(INPUT.question, {
      llmSizeRelease: false,
    });
  });

  it("checks the reserved list without the release while decision-llm-size-release is off", async () => {
    await makeDecision(
      ports({ llmSizeReleaseOn: vi.fn(() => Promise.resolve(false)) }),
      INPUT,
    );
    expect(reservedCategory).toHaveBeenCalledWith(INPUT.question, {
      llmSizeRelease: false,
    });
  });

  it("checks the reserved list with the release once decision-llm-size-release is on", async () => {
    await makeDecision(
      ports({ llmSizeReleaseOn: vi.fn(() => Promise.resolve(true)) }),
      INPUT,
    );
    expect(reservedCategory).toHaveBeenCalledWith(INPUT.question, {
      llmSizeRelease: true,
    });
  });
});
