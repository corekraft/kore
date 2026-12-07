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
  const settledBy = {
    label: "The issue that schedules the restore run",
    url: "https://github.com/corekraft/kore/issues/1",
  };

  it("accepts unproven that names the live run", () => {
    expect(problemsOf({ result: "unproven", settledBy })).toEqual([]);
  });

  it("refuses unproven that names no live run", () => {
    expect(problemsOf({ result: "unproven" })).toEqual([
      "- research[0].settledBy: missing. Link the open issue that schedules the live run that settles this finding, as { label, url }. If no live run can settle it, finish the check; write no page until then.",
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

  it("refuses a live run named only in words, with no link", () => {
    expect(
      problemsOf({ result: "unproven", settledBy: "a later run" }),
    ).toEqual([
      "- research[0].settledBy: must be an object. Write it as { ... } with the fields in the example.",
    ]);
  });

  it("refuses a link that is not https", () => {
    expect(
      problemsOf({
        result: "unproven",
        settledBy: { ...settledBy, url: "http://example.com/issues/1" },
      }),
    ).toEqual([
      "- research[0].settledBy.url: must be an https link. Write a full address that starts with https://.",
    ]);
  });

  it("refuses a link with no label", () => {
    expect(
      problemsOf({ result: "unproven", settledBy: { url: settledBy.url } }),
    ).toEqual([
      '- research[0].settledBy.label: missing. Add "label" as a plain string.',
    ]);
  });
});

describe("settledBy links an issue of this repository and nothing else", () => {
  it.each([
    "https://example.com/issues/1",
    "https://github.com/corekraft/kore/pull/1",
    "https://github.com/corekraft/other/issues/1",
    "https://GITHUB.com/corekraft/kore/issues/1",
    "https://github.com/corekraft/kore/issues/1/",
    "https://github.com/corekraft/kore/issues/1#issuecomment-2",
    "https://github.com/corekraft/kore/issues/0",
    "https://github.com/corekraft/kore/issues/",
  ])("refuses %s", (url) => {
    expect(
      problemsOf({ result: "unproven", settledBy: { label: "run", url } }),
    ).toEqual([
      "- research[0].settledBy.url: must be an issue of this repository. Write https://github.com/corekraft/kore/issues/<n>, the open issue that schedules the live run.",
    ]);
  });
});
