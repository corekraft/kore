import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADVISOR_FILES, matchedByParts } from "./matcher.js";
import { namesHardLimit } from "./hard-limits.js";
import { reservedCategory } from "./reserved.js";
import { classify, type ClassifyInput } from "./classify.js";

vi.mock("./matcher.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./matcher.js")>()),
  matchedByParts: vi.fn(),
}));
vi.mock("./hard-limits.js", () => ({ namesHardLimit: vi.fn() }));
vi.mock("./reserved.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./reserved.js")>()),
  reservedCategory: vi.fn(),
}));

const INPUT: ClassifyInput = {
  category: "naming",
  question: "Should the column be named Median or P50?",
  action: "Rename the column to Median.",
};

beforeEach(() => {
  vi.mocked(matchedByParts).mockReturnValue(undefined);
  vi.mocked(reservedCategory).mockReturnValue(undefined);
});

describe("classify", () => {
  it("routes a question to the advisor only when the declared category and the matcher both say so", () => {
    expect(classify(INPUT)).toEqual({ route: "advisor", signal: "agreed" });
  });

  it("routes a question to the owner when the matcher matches its text or its proposed action", () => {
    vi.mocked(matchedByParts).mockReturnValue("destruction");

    expect(classify(INPUT)).toEqual({ route: "owner", signal: "matched" });
    expect(matchedByParts).toHaveBeenCalledWith(
      {
        question: "Should the column be named Median or P50?",
        other: ["Rename the column to Median."],
      },
      false,
    );
  });

  it("routes a question that names the advisor's own files to the owner under advisor-files", () => {
    vi.mocked(matchedByParts).mockReturnValue(ADVISOR_FILES);

    expect(classify(INPUT)).toEqual({
      route: "owner",
      signal: "advisor-files",
    });
  });

  it("routes a declared category that is a reserved name to the owner, even when the text matches nothing", () => {
    expect(classify({ ...INPUT, category: "credentials" })).toEqual({
      route: "owner",
      signal: "reserved-category",
    });
    expect(matchedByParts).not.toHaveBeenCalled();
  });

  it("routes a declared category that a reserved pattern matches to the owner", () => {
    vi.mocked(reservedCategory).mockReturnValue("destruction");

    expect(classify({ ...INPUT, category: "delete-branch" })).toEqual({
      route: "owner",
      signal: "reserved-category",
    });
  });

  it("routes a category it cannot read, or a question or action with no text, to the owner as unclassifiable", () => {
    for (const bad of [
      { category: "" },
      { category: "Naming Rules" },
      { category: "a".repeat(65) },
      { question: "   " },
      { action: "" },
    ]) {
      expect(classify({ ...INPUT, ...bad })).toEqual({
        route: "owner",
        signal: "unclassifiable",
      });
    }
  });
});

describe("classify with the charter matcher on", () => {
  it("gives the advisor a category only the old reserved list holds", () => {
    vi.mocked(matchedByParts).mockReturnValue(undefined);

    expect(
      classify({ ...INPUT, category: "flag-activation", charterOn: true }),
    ).toEqual({ route: "advisor", signal: "agreed" });
    expect(matchedByParts).toHaveBeenLastCalledWith(
      { question: INPUT.question, other: [INPUT.action] },
      true,
    );
  });

  it("sends a question field that the matcher reads as hold all to the owner, with the question in that field", () => {
    const holdAll = "May we act while hold all stands";
    vi.mocked(namesHardLimit).mockReturnValue(false);
    vi.mocked(matchedByParts).mockImplementation(({ question }) =>
      question === holdAll ? "charter" : undefined,
    );

    expect(
      classify({
        ...INPUT,
        question: holdAll,
        action: "Record the decision in the issue as written",
        charterOn: true,
      }),
    ).toEqual({ route: "owner", signal: "matched" });
    expect(matchedByParts).toHaveBeenCalledWith(
      {
        question: holdAll,
        other: ["Record the decision in the issue as written"],
      },
      true,
    );
  });

  it("keeps a hard-limit category with the owner", () => {
    vi.mocked(namesHardLimit).mockReturnValue(true);

    expect(
      classify({ ...INPUT, category: "destruction", charterOn: true }),
    ).toEqual({ route: "owner", signal: "reserved-category" });
  });
});
