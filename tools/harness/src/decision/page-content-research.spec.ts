import { describe, expect, it } from "vitest";
import { PageError } from "./page-error.js";
import { parsePage } from "./page-content.js";
import { validContent } from "./page-content-support.js";

function problemsOf(finding: object): string[] {
  const content = validContent();
  const research = content.research.map((entry) => ({ ...entry, ...finding }));
  try {
    parsePage(JSON.stringify({ ...content, research }));
  } catch (error) {
    if (error instanceof PageError) {
      return error.message.split("\n").filter((line) => line.startsWith("- "));
    }
    throw error;
  }
  return [];
}

describe("research cannot be unfinished", () => {
  it("refuses a pending result and names the four allowed ones", () => {
    expect(problemsOf({ result: "pending" })).toEqual([
      '- research[0].result: "pending" is not allowed. Finish the research, then use one of: pass, work-needed, fail, unproven.',
    ]);
  });

  it.each(["pass", "work-needed", "fail"])("accepts %s", (result) => {
    expect(problemsOf({ result })).toEqual([]);
  });
});

describe("unproven is only for a finding that a named live run settles", () => {
  const settledBy = "A live restore run";

  it("accepts unproven that names the live run", () => {
    expect(problemsOf({ result: "unproven", settledBy })).toEqual([]);
  });

  it("refuses unproven that names no live run", () => {
    expect(problemsOf({ result: "unproven" })).toEqual([
      "- research[0].settledBy: missing. Name the live run that settles this finding. If no live run can settle it, finish the check; write no page until then.",
    ]);
  });

  it.each(["pass", "work-needed", "fail"])(
    "refuses settledBy on %s",
    (result) => {
      expect(problemsOf({ result, settledBy })).toEqual([
        `- research[0].settledBy: only an unproven finding takes it, and this one is ${result}. Remove it.`,
      ]);
    },
  );

  it("refuses a live run named by no words", () => {
    expect(problemsOf({ result: "unproven", settledBy: " " })).toEqual([
      "- research[0].settledBy: is empty. Write at least one word.",
    ]);
  });
});
