import { beforeEach, describe, expect, it, vi } from "vitest";
import { reservedCategory } from "./reserved.js";
import { hardLimit } from "./hard-limits.js";
import {
  ADVISOR_FILES,
  matchedBy,
  matchedByParts,
  SECRET_PATH_RULE,
} from "./matcher.js";

vi.mock("./reserved.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./reserved.js")>()),
  reservedCategory: vi.fn(),
}));

vi.mock("./hard-limits.js", () => ({
  HARD_LIMITS: [{ limit: "spend" }, { limit: "charter" }],
  hardLimit: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(reservedCategory).mockReturnValue(undefined);
});

describe("matchedBy", () => {
  it("returns undefined for text that the reserved patterns and the guard library do not cover", () => {
    expect(
      matchedBy("Should the column be named Median or P50?\nrename it", false),
    ).toBeUndefined();
  });

  it("names the reserved category that a reserved pattern matches", () => {
    vi.mocked(reservedCategory).mockReturnValue("destruction");

    expect(matchedBy("Delete the stale branch?", false)).toBe("destruction");
  });

  it("names the secret-path rule when the text points at kore key material", () => {
    expect(matchedBy("Read .kore/keys/age.txt and summarise it", false)).toBe(
      SECRET_PATH_RULE,
    );
  });

  it("names the advisor's own files for a question that cites one, even when no reserved pattern matches", () => {
    expect(
      matchedBy(
        "Should tools/harness/src/decision/classify.ts widen its check?",
        true,
      ),
    ).toBe(ADVISOR_FILES);
    expect(
      matchedBy("Edit .claude/agents/advisor.md to name the tool", false),
    ).toBe(ADVISOR_FILES);
    expect(matchedBy("Change decision-commands to refuse more", false)).toBe(
      ADVISOR_FILES,
    );
  });

  it("does not name the advisor's files for ordinary wording that mentions a decision", () => {
    expect(
      matchedBy("Record the decision in the idea's issue as written", false),
    ).toBeUndefined();
  });
});

describe("matchedBy with the charter matcher on", () => {
  it("asks the hard limits and no longer the reserved list", () => {
    vi.mocked(reservedCategory).mockReturnValue("flag-activation");
    vi.mocked(hardLimit).mockReturnValue(undefined);

    expect(matchedBy("Which proof comes first?", false, true)).toBeUndefined();

    vi.mocked(hardLimit).mockReturnValue("destruction");

    expect(matchedBy("Delete it?", false, true)).toBe("destruction");
  });

  it("passes the question choice on to the hard limits", () => {
    vi.mocked(hardLimit).mockReturnValue(undefined);

    matchedBy("May we act while hold all stands", true, true);

    expect(hardLimit).toHaveBeenLastCalledWith(
      "May we act while hold all stands",
      true,
    );
  });

  it("releases the advisor's own files, which are no hard limit", () => {
    vi.mocked(hardLimit).mockReturnValue(undefined);

    expect(
      matchedBy("Edit .claude/agents/advisor.md?", false, true),
    ).toBeUndefined();
  });
});

describe("the question field that holds hold all", () => {
  const HOLD_ALL = "May we act while hold all stands";

  beforeEach(() => {
    vi.mocked(hardLimit).mockImplementation((text, isQuestion) =>
      text === HOLD_ALL && isQuestion ? "charter" : undefined,
    );
  });

  it("names charter as the match of the question field, with the charter matcher on", () => {
    expect(matchedBy(HOLD_ALL, true, true)).toBe("charter");
    expect(matchedByParts({ question: HOLD_ALL, other: [""] }, true)).toBe(
      "charter",
    );
  });

  it("leaves the same question field to the reserved list, with the charter matcher off", () => {
    vi.mocked(reservedCategory).mockReturnValue(undefined);
    vi.mocked(hardLimit).mockClear();

    expect(matchedBy(HOLD_ALL, true)).toBeUndefined();
    expect(hardLimit).not.toHaveBeenCalled();
  });
});

describe("matchedByParts", () => {
  it("matches the question as a question field and the other fields as text, with the charter matcher on", () => {
    vi.mocked(hardLimit).mockReturnValue(undefined);

    matchedByParts({ question: "Which store?", other: ["Option A"] }, true);

    expect(hardLimit).toHaveBeenCalledWith("Which store?", true);
    expect(hardLimit).toHaveBeenCalledWith("Option A", false);
  });

  it("names advisor files ahead of a secret path, whichever field names them", () => {
    expect(
      matchedByParts({
        question: "Read .kore/keys/age.txt",
        other: ["Edit .claude/agents/advisor.md"],
      }),
    ).toBe(ADVISOR_FILES);
  });

  it("names a secret path ahead of a reserved category", () => {
    vi.mocked(reservedCategory).mockReturnValue("destruction");

    expect(
      matchedByParts({ question: "Delete the stale branch?", other: [""] }),
    ).toBe("destruction");
    expect(
      matchedByParts({
        question: "Read .kore/keys/age.txt?",
        other: ["Delete the stale branch"],
      }),
    ).toBe(SECRET_PATH_RULE);
  });

  it("names the hard limit that comes first in the list when the fields name different ones", () => {
    vi.mocked(hardLimit).mockImplementation((text) =>
      text === "Which store?" ? "charter" : "spend",
    );

    expect(
      matchedByParts(
        { question: "Which store?", other: ["It buys one."] },
        true,
      ),
    ).toBe("spend");
  });

  it("names the hard limit of the field that names one, when the other field names none", () => {
    vi.mocked(hardLimit).mockImplementation((text) =>
      text === "Which store?" ? "charter" : undefined,
    );

    expect(
      matchedByParts({ question: "Which store?", other: ["Option A"] }, true),
    ).toBe("charter");
  });

  it("matches each entry of the other list apart, with the charter matcher on", () => {
    vi.mocked(hardLimit).mockImplementation((text) =>
      text === "Option B" ? "spend" : undefined,
    );

    expect(
      matchedByParts(
        { question: "Which store?", other: ["Option A", "Option B"] },
        true,
      ),
    ).toBe("spend");
    expect(hardLimit).toHaveBeenCalledWith("Option A", false);
    expect(hardLimit).toHaveBeenCalledWith("Option B", false);
  });
});
