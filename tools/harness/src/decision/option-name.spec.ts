import { describe, expect, it } from "vitest";
import { optionLetterOf, optionNameOf, optionNamed } from "./option-name.js";

const labelOf = (option: string): string => {
  const colon = option.indexOf(":");
  return (colon === -1 ? option : option.slice(0, colon)).trim();
};

const OPTIONS_2763 = [
  "**(a) Nothing in the repository; rely on identities (ADR 0091).** Pane writes are bounded by GitHub App token scopes and rulesets.",
  "**(b) Role definition only.** Keep `tools: Read, Grep, Glob, Bash` in `.claude/agents/<role>.md`.",
  "**(c) Enforced read-only environment for read-only panes.** Run reader-type panes under an OS sandbox.",
  "**(d) Terminal-level permissions in hc.** Not assessed.",
  "**(e) Narrow no-merge refusal for read-only roles that hold a PR-write token**, by extending `role-no-merge` to them.",
];
const OPTIONS_2769 = [
  "**(a) The proposed shape, in four slices, with the amendments in the Recommendation.**",
  "**(b) Prune only a named worktree: `harness session prune <name> [--apply]`.**",
  "**(c) Dry run only; a person removes by hand.**",
  "**(d) Keep `session close --remove-worktree` as it is and do not delete that flag.**",
];
const OPTIONS_2770 = [
  "(e) Accept section 10 as written.",
  "(a) A new rule id, for example `role-guard-file`, with its own row.",
  "(b) A new id in audit, then requested, approved and activated.",
  "(c) Keep the id `role-read-only` for the guard-file refusal only.",
  "(d) A deny rule in `.claude/settings.json`.",
];

describe("optionLetterOf reads the letter an option opens with", () => {
  it("reads the letter of a line that opens with a parenthesised letter, bold or not", () => {
    expect(optionLetterOf("(b) Role definition only. Keep tools")).toBe("b");
    expect(
      optionLetterOf("**(a) Nothing in the repository; rely on identities.**"),
    ).toBe("a");
  });

  it("reads the letter of a line that opens with a letter and a colon, as the brief's A: and B: options do", () => {
    expect(optionLetterOf("A: the object store, costs more")).toBe("A");
  });

  it("reads the letter of a line that opens with a letter and a closing parenthesis", () => {
    expect(optionLetterOf("c) keep the row")).toBe("c");
  });

  it("reads the letter of a line that opens with a letter and a full stop, as the A., B. and C. options of a brief do", () => {
    expect(optionLetterOf("C. Keep the row in audit.")).toBe("C");
    expect(optionLetterOf("**C. Keep the row in audit.**")).toBe("C");
  });

  it("reads no letter from an abbreviation that opens with a letter and a full stop, such as e.g. or N.B.", () => {
    expect(optionLetterOf("e.g. keep the row")).toBeUndefined();
    expect(optionLetterOf("i.e. keep the row")).toBeUndefined();
    expect(optionLetterOf("N.B. keep the row")).toBeUndefined();
  });

  it("reads no letter from prose that opens with a word, so a sentence after the options is no option", () => {
    expect(
      optionLetterOf(
        "Which options keep the protection enforced at every step: (c) does, with no new id.",
      ),
    ).toBeUndefined();
    expect(
      optionLetterOf(
        "Note on section 10 as written: removing the row alone does not stop enforcement.",
      ),
    ).toBeUndefined();
  });

  it("reads no letter from a plain option name, from a number, or from a label with two letters", () => {
    expect(optionLetterOf("Yes, ship it")).toBeUndefined();
    expect(optionLetterOf("(1) keep the row")).toBeUndefined();
    expect(optionLetterOf("(bb) keep the row")).toBeUndefined();
    expect(optionLetterOf("")).toBeUndefined();
  });
});

describe("optionNameOf names an option by its letter, else by its label", () => {
  it("names a lettered option of #2763 by its letter, not by its bold label", () => {
    expect(optionNameOf(OPTIONS_2763[1] ?? "", labelOf)).toBe("b");
  });

  it("names a bulleted option of #2770 by its letter", () => {
    expect(optionNameOf(OPTIONS_2770[0] ?? "", labelOf)).toBe("e");
  });

  it("names an option that opens with no letter by its label, as before", () => {
    expect(optionNameOf("Ship it now: today", labelOf)).toBe("Ship it now");
  });
});

describe("optionNamed finds the option a reply or a reading names (#2846)", () => {
  it("finds the option whose label starts with (b) for the letter b, in any case", () => {
    expect(optionNamed(OPTIONS_2763, "b", labelOf)).toBe(OPTIONS_2763[1]);
    expect(optionNamed(OPTIONS_2763, "B", labelOf)).toBe(OPTIONS_2763[1]);
  });

  it("finds the (e) option of #2770, whose bullet carries no bold", () => {
    expect(optionNamed(OPTIONS_2770, "e", labelOf)).toBe(OPTIONS_2770[0]);
  });

  it("finds the (a) option of #2769, whose label is a bold sentence", () => {
    expect(optionNamed(OPTIONS_2769, "a", labelOf)).toBe(OPTIONS_2769[0]);
  });

  it("finds a lettered option by its whole label, in any case, when the label is not a letter", () => {
    const options = [
      "(a) Keep both stores: the object store and the disk",
      "(b) Local disk only: it costs less",
    ];

    expect(optionNamed(options, "(B) LOCAL DISK ONLY", labelOf)).toBe(
      options[1],
    );
  });

  it("finds an option that opens with no letter by its whole label, in any case", () => {
    expect(
      optionNamed(["Ship it now", "Hold it"], "ship it NOW", labelOf),
    ).toBe("Ship it now");
  });

  it("finds no option for a letter the brief does not have, so the caller refuses it", () => {
    expect(optionNamed(OPTIONS_2763, "z", labelOf)).toBeUndefined();
  });

  it("finds the option that opens with a letter and a full stop, for a reply that names that letter in any case", () => {
    const options = [
      "A. Merge the pull request as filed, on the owner's review of the diff.",
      "B. Refine the precheck first, as its own decision.",
      "C. Split the diff. The DNS node port returns later in its own change.",
      "D. Hold the pull request open and decide nothing now.",
    ];

    expect(optionNamed(options, "C", labelOf)).toBe(options[2]);
    expect(optionNamed(options, "c", labelOf)).toBe(options[2]);
  });

  it("finds no option for a letter that no option opens with, when every option opens with a full stop", () => {
    const options = ["A. Keep both stores.", "B. Local disk only."];

    expect(optionNamed(options, "C", labelOf)).toBeUndefined();
  });

  it("names an option that opens with a letter and a full stop by that letter", () => {
    expect(optionNameOf("C. Keep the row in audit.", labelOf)).toBe("C");
  });
});
