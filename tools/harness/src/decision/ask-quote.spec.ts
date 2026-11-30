import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { askOwner } from "./ask.js";
import {
  BRIEF,
  ENV,
  INPUT,
  OUTSIDE_QUOTE,
  QUESTION_TEXT,
  TARGET,
  ports,
} from "./ask-support.js";
import { counterArgumentsOf, outsideProductRefusal } from "./ask-outside.js";
import { classify } from "./classify.js";
import { reservedCategory } from "./reserved.js";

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

beforeEach(() => {
  vi.mocked(reservedCategory).mockReturnValue(undefined);
  vi.mocked(classify).mockReturnValue({
    route: "owner",
    signal: "reserved-category",
  });
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED QUESTION" });
  vi.mocked(outsideProductRefusal).mockReturnValue(undefined);
  vi.mocked(counterArgumentsOf).mockReturnValue([]);
});

describe("askOwner quotes the counter-arguments on the question", () => {
  it("quotes the outside-product counter-argument under the question, with its challenger session and link, before the answer line", async () => {
    vi.mocked(counterArgumentsOf).mockReturnValue([OUTSIDE_QUOTE]);
    const p = ports({ outsideProductOn: vi.fn(() => Promise.resolve(true)) });

    await askOwner(p, INPUT);

    expect(counterArgumentsOf).toHaveBeenCalledWith(BRIEF, 878);
    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "decision ask",
      "Question for the owner (credentials): Which token should the digest use?\n\nProposed action: Store the new token in the local overlay.\n\nStrongest counter-argument from the outside-product verdict (challenger session challenger-outside, https://github.com/corekraft/kore/issues/878#issuecomment-2):\n> The token is shared with the release bot.\n\nAnswer with a plain comment on this issue.",
    );
    expect(p.post).toHaveBeenCalledWith(TARGET, "SIGNED QUESTION");
  });

  it("quotes a multi-line counter-argument line by line, marking a blank line with a bare quote marker", async () => {
    vi.mocked(counterArgumentsOf).mockReturnValue([
      { ...OUTSIDE_QUOTE, counterArgument: "First point.\n\nSecond point." },
    ]);
    const p = ports({ outsideProductOn: vi.fn(() => Promise.resolve(true)) });

    await askOwner(p, INPUT);

    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "decision ask",
      expect.stringContaining(
        "):\n> First point.\n>\n> Second point.\n\nAnswer with a plain comment on this issue.",
      ),
    );
  });

  it("quotes the in-product counter-argument under its own heading, after the outside-product one", async () => {
    vi.mocked(counterArgumentsOf).mockReturnValue([
      OUTSIDE_QUOTE,
      {
        perspective: "in-product",
        session: "reviewer-inside",
        url: "https://github.com/corekraft/kore/issues/878#issuecomment-3",
        counterArgument: "The release bot reads it only at boot.",
      },
    ]);
    const p = ports({ outsideProductOn: vi.fn(() => Promise.resolve(true)) });

    await askOwner(p, INPUT);

    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "decision ask",
      expect.stringMatching(
        /outside-product verdict[^\n]*\n> The token is shared with the release bot\.\n\nStrongest counter-argument from the in-product verdict \(challenger session reviewer-inside, https:\/\/github\.com\/corekraft\/kore\/issues\/878#issuecomment-3\):\n> The release bot reads it only at boot\.\n\nAnswer with a plain comment/,
      ),
    );
  });

  it("posts and labels as before when the brief has no counter-argument to quote", async () => {
    const p = ports({ outsideProductOn: vi.fn(() => Promise.resolve(true)) });

    await askOwner(p, INPUT);

    expect(signedBody).toHaveBeenCalledWith(ENV, "decision ask", QUESTION_TEXT);
    expect(p.label).toHaveBeenCalledWith(TARGET, "needs-info");
    expect(p.post).toHaveBeenCalledWith(TARGET, "SIGNED QUESTION");
  });
});
