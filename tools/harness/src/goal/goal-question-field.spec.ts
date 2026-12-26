import { describe, expect, it } from "vitest";
import { hardLimitQuestions } from "./goal-metrics.js";

function briefBody(question: string): string {
  return [
    "### Question",
    "",
    question,
    "",
    "### Declared category",
    "",
    "Product scope",
    "",
    "### Options",
    "",
    "A. Take the first.",
    "B. Take the second.",
    "",
    "### Evidence links",
    "",
    "- #2246",
    "",
    "### Recommendation",
    "",
    "Option A, because the restore drill needs it.",
    "",
    "### Two-way-door tests",
    "",
    "- [x] Behind an off flag, or changes no behaviour",
    "- [x] git revert undoes it completely",
    "- [x] No external effect: nothing bought, published, emailed or issued as a credential",
    "- [x] Destroys nothing and supersedes no accepted ADR",
    "",
    "### What was tried to make it reversible",
    "",
    "- flag: a flag, behind which the store is read but not written.",
    "- split: none, the store is one unit.",
    "- staged: none, the change is one step.",
    "- alternative: none, the store stays as it is.",
    "- first step: write the store read-only first.",
    "",
    "### Unblocks",
    "",
    "#101 and #102",
    "",
    "### Recommended default and its date, or none",
    "",
    "Option B, 2026-12-10",
  ].join("\n");
}

describe("hardLimitQuestions with the charter matcher off, as on main", () => {
  it("does not count a brief question that names hold all", () => {
    const found = hardLimitQuestions([
      {
        issue: 7,
        title: "Restore drill",
        body: briefBody("May we act while hold all stands"),
      },
    ]);

    expect(found).toEqual([]);
  });

  it("counts a brief question that names a deletion", () => {
    const found = hardLimitQuestions([
      {
        issue: 8,
        title: "Stale store",
        body: briefBody("Delete the stale store?"),
      },
    ]);

    expect(found).toEqual([{ issue: 8, title: "Stale store" }]);
  });
});
