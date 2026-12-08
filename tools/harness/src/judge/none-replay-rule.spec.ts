import { describe, expect, it } from "vitest";
import { revertedNumbers, unreadIssues } from "./none-replay.js";

describe("revertedNumbers: a revert the harness writes names the pull request it undoes", () => {
  it("finds the pull request from the harness revert title, which carries its number", () => {
    expect(
      revertedNumbers([
        { number: 10, title: "fix(judge): close a gap" },
        {
          number: 11,
          title: "revert(harness): undo refuted idea 42 (#10)",
        },
      ]),
    ).toEqual([10]);
  });

  it("finds the pull request from a git revert subject that quotes its title", () => {
    expect(
      revertedNumbers([
        { number: 10, title: "fix(judge): close a gap" },
        { number: 11, title: 'Revert "fix(judge): close a gap"' },
      ]),
    ).toEqual([10]);
  });

  it("names nothing for a title that is not a revert", () => {
    expect(
      revertedNumbers([{ number: 10, title: "fix(judge): close a gap" }]),
    ).toEqual([]);
  });
});

describe("unreadIssues: a closed issue that cannot be read is a failed replay read", () => {
  it("names an issue whose labels could not be read, with its cause", () => {
    expect(
      unreadIssues([
        {
          ref: "corekraft/kore#3650",
          own: true,
          labels: undefined,
          cause: "gh could not reach the issue",
        },
      ]),
    ).toEqual([
      "closed issue corekraft/kore#3650 could not be read: gh could not reach the issue",
    ]);
  });

  it("names the closing references when they could not be read at all", () => {
    expect(unreadIssues(undefined)).toEqual([
      "the issues it closes could not be read",
    ]);
  });

  it("names nothing when every closed issue has its labels", () => {
    expect(
      unreadIssues([{ ref: "corekraft/kore#1", own: true, labels: ["bug"] }]),
    ).toEqual([]);
  });
});
