import { describe, expect, it, vi } from "vitest";
import { parseBrief, type BriefFieldKey, type DecisionBrief } from "./brief.js";

// brief.ts reads an option's letter through optionLetterOf, which option-name.spec.ts tests. This stand-in reads no
// letter, so every listed line is an option, as a list with no lettered line reads; brief-options.spec.ts tests the
// lettered selection alone.
vi.mock("./option-name.js", () => ({ optionLetterOf: vi.fn() }));

/**
 * A decision issue body as GitHub renders the brief form (ADR 0191): each field is a `### <label>`
 * section, an empty optional field reads `_No response_`, and the four tests are checkboxes.
 */
type Section = readonly [heading: string, text: string];

const COMPLETE: readonly Section[] = [
  ["Question", "Which store holds the backups?"],
  [
    "Declared category",
    "Architecture (a new dependency or external service, a change of who owns a resource)",
  ],
  [
    "Options",
    "- A: the object store, costs more\n- B: the local disk, costs less",
  ],
  [
    "Evidence links",
    "- #2246\n- https://github.com/corekraft/kore/issues/2239",
  ],
  ["Recommendation", "Option A, because the restore drill needs it."],
  [
    "Two-way-door tests",
    [
      "- [x] Behind an off flag, or changes no behaviour",
      "- [ ] git revert undoes it completely",
      "- [x] No external effect: nothing bought, published, emailed or issued as a credential",
      "- [ ] Destroys nothing and supersedes no accepted ADR",
    ].join("\n"),
  ],
  [
    "What was tried to make it reversible",
    "A flag, behind which the store is read but not written.",
  ],
  ["Unblocks", "#101 and #102"],
  ["Recommended default and its date, or none", "Option B, 2026-12-10"],
];

const FIELD_HEADINGS: Record<BriefFieldKey, string> = {
  question: "Question",
  category: "Declared category",
  options: "Options",
  evidence: "Evidence links",
  recommendation: "Recommendation",
  tests: "Two-way-door tests",
  reversibility: "What was tried to make it reversible",
  unblocks: "Unblocks",
  default: "Recommended default and its date, or none",
};

const FIELDS: readonly BriefFieldKey[] = [
  "question",
  "category",
  "options",
  "evidence",
  "recommendation",
  "tests",
  "reversibility",
  "unblocks",
  "default",
];

const COMPLETE_BRIEF: DecisionBrief = {
  question: "Which store holds the backups?",
  category: "architecture",
  options: ["A: the object store, costs more", "B: the local disk, costs less"],
  evidence: ["#2246", "https://github.com/corekraft/kore/issues/2239"],
  recommendation: "Option A, because the restore drill needs it.",
  tests: {
    flagOrNoChange: true,
    revertable: false,
    noExternalEffect: true,
    destroysNothing: false,
  },
  reversibility: "A flag, behind which the store is read but not written.",
  unblocks: [101, 102],
  default: { kind: "dated", option: "Option B", date: "2026-12-10" },
};

const render = (sections: readonly Section[]): string =>
  sections.map(([heading, text]) => `### ${heading}\n\n${text}\n`).join("\n");

/** The complete body with one field's text replaced. */
const withText = (field: BriefFieldKey, text: string): string =>
  render(
    COMPLETE.map(([heading, value]) =>
      heading === FIELD_HEADINGS[field] ? [heading, text] : [heading, value],
    ),
  );

/** The complete body with one field's section removed altogether. */
const withoutSection = (field: BriefFieldKey): string =>
  render(COMPLETE.filter(([heading]) => heading !== FIELD_HEADINGS[field]));

/** The fields a parse reports missing, or none when it returned a brief. */
function missingOf(body: string): BriefFieldKey[] {
  const result = parseBrief(body);
  return "missing" in result ? result.missing.map((item) => item.field) : [];
}

/** The reason a parse gives for one missing field, or undefined when it does not report it. */
function reasonOf(body: string, field: BriefFieldKey): string | undefined {
  const result = parseBrief(body);
  return "missing" in result
    ? result.missing.find((item) => item.field === field)?.reason
    : undefined;
}

describe("parseBrief on a complete brief", () => {
  it("returns the typed brief the form's answers say", () => {
    expect(parseBrief(render(COMPLETE))).toEqual({ brief: COMPLETE_BRIEF });
  });

  it("reads a brief with CRLF line endings the same as one with LF", () => {
    expect(parseBrief(render(COMPLETE).replace(/\n/g, "\r\n"))).toEqual({
      brief: COMPLETE_BRIEF,
    });
  });

  it("ignores text before the first heading, such as a sender line and writer marker", () => {
    const body = [
      "sender: researcher issue-2246-brief-parser (decision brief)",
      "<!-- decision-writer role=researcher session=issue-2246-brief-parser model=claude-haiku-5-5 -->",
      render(COMPLETE),
    ].join("\n");
    expect(parseBrief(body)).toEqual({ brief: COMPLETE_BRIEF });
  });

  it("keeps a heading that is not a brief field inside the text above it", () => {
    const body = withText(
      "recommendation",
      "Option A.\n\n### A side note the owner wrote\n\nIt stays here.",
    );
    expect(parseBrief(body)).toMatchObject({
      brief: {
        recommendation:
          "Option A.\n\n### A side note the owner wrote\n\nIt stays here.",
      },
    });
  });
});

describe("parseBrief reports each missing field", () => {
  it.each(FIELDS)("reports %s alone when its section is removed", (field) => {
    expect(missingOf(withoutSection(field))).toEqual([field]);
  });

  it.each(FIELDS)("reports %s alone when its text is empty", (field) => {
    expect(missingOf(withText(field, "   "))).toEqual([field]);
  });

  it.each(FIELDS)("reports %s alone when it reads _No response_", (field) => {
    expect(missingOf(withText(field, "_No response_"))).toEqual([field]);
  });

  it("reports every field when the body is all _No response_", () => {
    const body = render(
      COMPLETE.map(([heading]) => [heading, "_No response_"] as const),
    );
    expect(missingOf(body)).toEqual(FIELDS);
  });

  it("reports a field whose heading appears twice, since the brief is then ambiguous", () => {
    const body = `${render(COMPLETE)}\n${render([["Question", "A second one?"]])}`;
    expect(missingOf(body)).toEqual(["question"]);
    expect(reasonOf(body, "question")).toBe(
      'its heading "Question" appears more than once; keep one "### Question" section and merge the others into it',
    );
  });

  it("tells the author to add the missing heading from the form, not only that it is absent", () => {
    expect(reasonOf(withoutSection("question"), "question")).toBe(
      'its heading "Question" is absent from the body; add the "### Question" section from the decision brief form',
    );
  });

  it("gives a reason for every missing field", () => {
    const result = parseBrief(withoutSection("options"));
    expect(result).toEqual({
      missing: [{ field: "options", reason: expect.any(String) }],
    });
  });
});

describe("parseBrief on the tests and the category", () => {
  it("reads an unticked test as false, not as missing", () => {
    const allUnticked = withText(
      "tests",
      [
        "- [ ] Behind an off flag, or changes no behaviour",
        "- [ ] git revert undoes it completely",
        "- [ ] No external effect: nothing bought, published, emailed or issued as a credential",
        "- [ ] Destroys nothing and supersedes no accepted ADR",
      ].join("\n"),
    );
    const result = parseBrief(allUnticked);
    expect(result).toEqual({
      brief: expect.objectContaining({
        tests: {
          flagOrNoChange: false,
          revertable: false,
          noExternalEffect: false,
          destroysNothing: false,
        },
      }),
    });
  });

  it("reports the tests missing when the section does not list four tests", () => {
    const body = withText(
      "tests",
      "- [x] Behind an off flag, or changes no behaviour",
    );
    expect(missingOf(body)).toEqual(["tests"]);
    expect(reasonOf(body, "tests")).toMatch(/four/);
  });

  it.each([
    ["Product scope", "product-scope"],
    ["ADR refinement (the accepted ADR stands)", "adr-refinement"],
    [
      "Another reserved category (destruction, guardrail mode)",
      "other-reserved",
    ],
  ])("maps the declared category %s to %s", (text, category) => {
    expect(parseBrief(withText("category", text))).toMatchObject({
      brief: { category },
    });
  });

  it("reports the category missing when it is not one of the declared categories", () => {
    const body = withText("category", "Something the form does not offer");
    expect(missingOf(body)).toEqual(["category"]);
  });
});

describe("parseBrief on the default and its date", () => {
  it("reads none as a one-way door with no default", () => {
    expect(parseBrief(withText("default", "none"))).toMatchObject({
      brief: { default: { kind: "none" } },
    });
  });

  it("reads a default and a date in either order", () => {
    expect(
      parseBrief(withText("default", "2026-12-10, Option B")),
    ).toMatchObject({
      brief: {
        default: { kind: "dated", option: "Option B", date: "2026-12-10" },
      },
    });
  });

  it("reports the default missing when the date is not written YYYY-MM-DD", () => {
    const body = withText("default", "Option B, 10 December 2026");
    expect(missingOf(body)).toEqual(["default"]);
    expect(reasonOf(body, "default")).toMatch(/YYYY-MM-DD/);
  });

  it("reports the default missing when the date is not a real day", () => {
    const body = withText("default", "Option B, 2026-02-30");
    expect(missingOf(body)).toEqual(["default"]);
    expect(reasonOf(body, "default")).toMatch(/2026-02-30.*not a real date/);
  });

  it("reports the default missing when it names more than one date", () => {
    const body = withText("default", "Option B, 2026-12-10 or 2026-12-11");
    expect(missingOf(body)).toEqual(["default"]);
    expect(reasonOf(body, "default")).toMatch(/more than one date/);
  });

  it("reports the default missing when it gives a date and no default", () => {
    const body = withText("default", "2026-12-10");
    expect(missingOf(body)).toEqual(["default"]);
    expect(reasonOf(body, "default")).toMatch(/names no default/);
  });
});

describe("parseBrief on the unblocks and the options", () => {
  it("reads none as an empty list of unblocked issues", () => {
    expect(parseBrief(withText("unblocks", "none"))).toMatchObject({
      brief: { unblocks: [] },
    });
  });

  it("reads each issue number once, however it is written", () => {
    expect(
      parseBrief(withText("unblocks", "#101, #102 and #101 again")),
    ).toMatchObject({ brief: { unblocks: [101, 102] } });
  });

  it("reports unblocks missing when it names no issue number and is not none", () => {
    const body = withText("unblocks", "the owner queue");
    expect(missingOf(body)).toEqual(["unblocks"]);
    expect(reasonOf(body, "unblocks")).toMatch(/issue number/);
  });

  it("reads each option and evidence line without its bullet, and drops blank lines", () => {
    expect(parseBrief(withText("options", "- A\n\n* B\n1. C"))).toMatchObject({
      brief: { options: ["A", "B", "C"] },
    });
    expect(parseBrief(withText("evidence", "- #2246\n\n"))).toMatchObject({
      brief: { evidence: ["#2246"] },
    });
  });
});
