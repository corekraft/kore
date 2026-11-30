import { describe, expect, it, vi } from "vitest";
import { parseBrief } from "./brief.js";

// brief.ts reads an option's letter through optionLetterOf, which option-name.spec.ts tests. This stand-in reads no
// letter, so every listed line is an option, as a list with no lettered line reads.
vi.mock("./option-name.js", () => ({ optionLetterOf: vi.fn() }));

/**
 * A decision issue body as GitHub renders the brief form (ADR 0191). Every section but the
 * reversibility one is complete, so a refusal is about that section alone.
 */
const SECTIONS: readonly (readonly [heading: string, text: string])[] = [
  ["Question", "Which store holds the backups?"],
  [
    "Declared category",
    "Architecture (a new dependency or external service, a change of who owns a resource)",
  ],
  ["Options", "- A: the object store\n- B: the local disk"],
  ["Evidence links", "- #2246"],
  ["Recommendation", "Option A, because the restore drill needs it."],
  [
    "Two-way-door tests",
    [
      "- [x] Behind an off flag, or changes no behaviour",
      "- [ ] git revert undoes it completely",
      "- [x] No external effect: nothing bought, published, emailed or issued as a credential",
      "- [x] Destroys nothing and supersedes no accepted ADR",
    ].join("\n"),
  ],
  [
    "What was tried to make it reversible",
    "none tried: the decision is one-way",
  ],
  ["Unblocks", "#2300"],
  ["Recommended default and its date, or none", "none"],
];

const REVERSIBILITY = "What was tried to make it reversible";

/** The brief form's body, with the reversibility section's text replaced by the given text. */
function bodyWith(
  reversibility: string,
  sections: readonly (readonly [string, string])[] = SECTIONS,
): string {
  return sections
    .map(
      ([heading, text]) =>
        `### ${heading}\n\n${heading === REVERSIBILITY ? reversibility : text}\n`,
    )
    .join("\n");
}

/** What each of the five lines says was tried, and why it did not make the decision two-way. */
const TRIED_TEXT = {
  flag: "behind an off flag, so turning it off gives back today's behaviour",
  split:
    "the store choice is the irreversible core; the readers and the schema move back",
  staged: "a dry run against a copy of the store, which changed nothing",
  alternative:
    "keep both stores and read the old one, which costs a second copy",
  firstStep:
    "move one reader to the new store behind the flag, which a revert undoes",
};

/** The reversibility section with all five lines, as the research-first form asks for them. */
const FIVE_LINES = [
  `- flag: ${TRIED_TEXT.flag}`,
  `- split: ${TRIED_TEXT.split}`,
  `- staged: ${TRIED_TEXT.staged}`,
  `- alternative: ${TRIED_TEXT.alternative}`,
  `- first step: ${TRIED_TEXT.firstStep}`,
].join("\n");

const BRIEF = {
  question: "Which store holds the backups?",
  category: "architecture",
  options: ["A: the object store", "B: the local disk"],
  evidence: ["#2246"],
  recommendation: "Option A, because the restore drill needs it.",
  tests: {
    flagOrNoChange: true,
    revertable: false,
    noExternalEffect: true,
    destroysNothing: true,
  },
  unblocks: [2300],
  default: { kind: "none" },
} as const;

const ON = { researchFirst: true };

/** The missing fields, with their reasons, that a parse with decision-research-first on gives. */
function refusedWithFlagOn(body: string) {
  const result = parseBrief(body, ON);
  return "missing" in result ? result.missing : [];
}

describe("parseBrief with decision-research-first on", () => {
  it("returns tried with each of the five lines, and keeps the section as reversibility", () => {
    expect(parseBrief(bodyWith(FIVE_LINES), ON)).toEqual({
      brief: {
        ...BRIEF,
        reversibility: FIVE_LINES,
        tried: TRIED_TEXT,
      },
    });
  });

  it("reads the five lines whatever their bullet and their order", () => {
    const shuffled = FIVE_LINES.split("\n")
      .reverse()
      .map((line) => line.replace(/^- /, "* "))
      .join("\n");
    expect(parseBrief(bodyWith(shuffled), ON)).toMatchObject({
      brief: { tried: TRIED_TEXT },
    });
  });

  it("refuses a section missing lines, and names each missing line", () => {
    const lines = FIVE_LINES.split("\n")
      .filter((line) => !/^- (split|staged):/.test(line))
      .join("\n");
    expect(refusedWithFlagOn(bodyWith(lines))).toEqual([
      {
        field: "reversibility",
        reason: expect.stringContaining('these lines: "split", "staged";'),
      },
    ]);
  });

  it("names every line when the section has none of them", () => {
    const [refusal] = refusedWithFlagOn(
      bodyWith("none tried: the decision is one-way"),
    );
    expect(refusal?.field).toBe("reversibility");
    for (const label of [
      "flag",
      "split",
      "staged",
      "alternative",
      "first step",
    ]) {
      expect(refusal?.reason).toContain(`"${label}"`);
    }
  });

  it("refuses a line with no text after its label, and names that line as missing", () => {
    const lines = FIVE_LINES.replace(
      `- first step: ${TRIED_TEXT.firstStep}`,
      "- first step:",
    );
    expect(refusedWithFlagOn(bodyWith(lines))).toEqual([
      {
        field: "reversibility",
        reason: expect.stringContaining('"first step"'),
      },
    ]);
  });

  it("reports another missing field with the lines, so the author fixes both in one pass", () => {
    const body = bodyWith(
      "none tried",
      SECTIONS.filter(([heading]) => heading !== "Question"),
    );
    expect(refusedWithFlagOn(body).map((item) => item.field)).toEqual([
      "question",
      "reversibility",
    ]);
  });
});

describe("parseBrief with decision-research-first off", () => {
  it("parses a section without the five lines as it does today, with no tried", () => {
    const body = bodyWith("none tried: the decision is one-way");
    const expected = {
      brief: { ...BRIEF, reversibility: "none tried: the decision is one-way" },
    };
    expect(parseBrief(body)).toEqual(expected);
    expect(parseBrief(body, { researchFirst: false })).toEqual(expected);
    expect(parseBrief(body)).not.toHaveProperty(["brief", "tried"]);
  });

  it("keeps five lines as the reversibility text, with no tried, when the flag is off", () => {
    expect(parseBrief(bodyWith(FIVE_LINES))).toEqual({
      brief: { ...BRIEF, reversibility: FIVE_LINES },
    });
  });
});
