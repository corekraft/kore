import { describe, expect, it } from "vitest";
import { proveNotes } from "./release-notes.js";
import {
  CHORE,
  FEAT,
  FEAT_BULLET,
  HEADING,
  REPO,
  SECTION,
  SECTIONS,
  URL,
  bulletOf,
  commit,
  refusalOf,
  sectionOf,
} from "./release-support.js";

const refusal = (section: string, commits = [FEAT, CHORE]) =>
  refusalOf(() =>
    proveNotes({
      repo: REPO,
      commits,
      sections: SECTIONS,
      heading: HEADING,
      section,
    }),
  );

const features = (...bullets: string[]) =>
  sectionOf("### Features", "", ...bullets);

describe("the notes of a release", () => {
  it("hold for a section with one bullet for the one feat", () => {
    expect(refusal(SECTION)).toBeUndefined();
  });
});

describe("rule 11, the section heading", () => {
  it.each([
    ["another date", HEADING.replace("2026-12-07", "2026-12-08")],
    ["another compare link", HEADING.replace("v0.51.0...", "v0.50.0...")],
    ["another version", HEADING.replace("[0.52.0]", "[0.53.0]")],
  ])("refuses %s", (_, heading) => {
    expect(refusal(SECTION.replace(HEADING, heading))).toEqual({
      rule: 11,
      reason: `the section heading is not "${HEADING}"`,
    });
  });
});

const FIXED = commit("f2f2f2f2", "fix: stop the leak");
const FIXED_BULLET = bulletOf(FIXED.sha, "stop the leak");

describe("rule 12, the lines of the section", () => {
  const stray = (line: string) =>
    `the section line "${line}" is not a bullet or a section heading of the config in config order`;

  it("proves two headings in config order", () => {
    const section = features(
      FEAT_BULLET,
      "",
      "### Bug fixes",
      "",
      FIXED_BULLET,
    );

    expect(refusal(section, [FIXED, FEAT])).toBeUndefined();
  });

  it.each([
    ["a line of text", features(FEAT_BULLET, "and more"), stray("and more")],
    [
      "a heading the config does not have",
      sectionOf("### Extras", "", FEAT_BULLET),
      stray("### Extras"),
    ],
    [
      "a hidden heading",
      features(FEAT_BULLET, "", "### Chores"),
      stray("### Chores"),
    ],
    [
      "headings out of config order",
      sectionOf(
        "### Bug fixes",
        "",
        FIXED_BULLET,
        "### Features",
        "",
        FEAT_BULLET,
      ),
      stray("### Features"),
    ],
    [
      "a heading with no bullet before the next",
      features("", "### Bug fixes", "", FIXED_BULLET),
      'the section heading "### Features" has no bullet',
    ],
    [
      "a last heading with no bullet",
      features(FEAT_BULLET, "", "### Bug fixes"),
      'the section heading "### Bug fixes" has no bullet',
    ],
  ])("refuses %s", (_, section, reason) => {
    expect(refusal(section, [FEAT, FIXED])).toEqual({ rule: 12, reason });
  });
});

describe("rule 13, one bullet for each commit that the notes show", () => {
  it("refuses a feat that reached main after the parent of the head", () => {
    const late = commit("1a7e1a7e", "feat: arrive late (#9)");

    expect(refusal(SECTION, [late, CHORE, FEAT])).toEqual({
      rule: 13,
      reason: "commit 1a7e1a7 has no bullet",
    });
  });

  it.each(["fix", "perf", "refactor", "docs"])(
    "refuses a %s commit with no bullet",
    (type) => {
      const silent = commit("51157777", `${type}: say nothing (#9)`);

      expect(refusal(SECTION, [silent, FEAT])).toEqual({
        rule: 13,
        reason: "commit 5115777 has no bullet",
      });
    },
  );

  it("refuses a bullet for a commit that the notes do not show", () => {
    const bullet = bulletOf(CHORE.sha, `tidy ([#3](${URL}/issues/3))`);

    expect(refusal(features(FEAT_BULLET, bullet))).toEqual({
      rule: 13,
      reason: `the bullet "${bullet}" names no feat, fix, perf, refactor or docs commit since the last release`,
    });
  });

  it("refuses two bullets for one commit", () => {
    expect(refusal(features(FEAT_BULLET, FEAT_BULLET))).toEqual({
      rule: 13,
      reason: "two bullets name commit a1b2c3d",
    });
  });

  it("refuses a bullet under the section of another type", () => {
    expect(refusal(sectionOf("### Bug fixes", "", FEAT_BULLET))).toEqual({
      rule: 13,
      reason: 'the bullet for commit a1b2c3d is not under "### Features"',
    });
  });

  it.each([
    ["another scope", FEAT_BULLET.replace("**canary:**", "**judge:**")],
    ["no scope", FEAT_BULLET.replace("**canary:** ", "")],
    ["another description", FEAT_BULLET.replace("a log", "the log")],
    ["another pull request link", FEAT_BULLET.replace("issues/2", "issues/7")],
    ["text after the commit link", `${FEAT_BULLET} and more`],
    [
      "a close link to another repository",
      `${FEAT_BULLET}, closes [#2](https://github.com/x/y/issues/2)`,
    ],
    [
      "a close link whose number and address differ",
      `${FEAT_BULLET}, closes [#2](${URL}/issues/3)`,
    ],
  ])("refuses a bullet with %s", (_, bullet) => {
    expect(refusal(features(bullet))).toEqual({
      rule: 13,
      reason: `the bullet "${bullet}" does not match commit a1b2c3d`,
    });
  });
});

const closes = (...numbers: number[]) =>
  `, closes ${numbers.map((n) => `[#${n}](${URL}/issues/${n})`).join(" ")}`;

describe("rule 13, the close numbers of a bullet", () => {
  const referring = commit(
    "a1b2c3d4",
    "feat: add it\n\nRefs #40\nFixes #41\nsee #420",
  );
  const closing = (tail: string) =>
    refusal(features(`${bulletOf(referring.sha, "add it")}${tail}`), [
      referring,
    ]);

  it("proves each close number that the commit message names", () => {
    expect(closing(closes(40, 41))).toBeUndefined();
  });

  it.each([99, 4, 42])(
    "refuses the close number %i that the message does not name",
    (number) => {
      expect(closing(closes(40, number))).toEqual({
        rule: 13,
        reason: `commit a1b2c3d does not name #${number}, which its bullet closes`,
      });
    },
  );
});

const featureWith = (description: string, shown: string) => {
  const feat = commit("a1b2c3d4", `feat(canary): ${description}`);
  return refusal(features(bulletOf(feat.sha, `**canary:** ${shown}`)), [feat]);
};

describe("rule 13, the links in a description", () => {
  it("links each issue and user as release-please does", () => {
    expect(
      featureWith(
        "follow #7 for @octo, keep `@types/node` and a@b.com",
        `follow [#7](${URL}/issues/7) for [@octo](https://github.com/octo), keep \`@types/node\` and a@b.com`,
      ),
    ).toBeUndefined();
  });
});

describe("rule 14, angle brackets in a description", () => {
  it("proves a bracket shown as an entity, and a raw one in a backtick span", () => {
    expect(
      featureWith("add <x> and `<y>`", "add &lt;x&gt; and `<y>`"),
    ).toBeUndefined();
  });

  it("refuses a raw bracket outside a backtick span", () => {
    expect(featureWith("add <x>", "add <x>")).toEqual({
      rule: 14,
      reason: 'the bullet for commit a1b2c3d shows "<" or ">" unescaped',
    });
  });
});

describe("rule 15, the scope", () => {
  const scoped = (scope: string) => {
    const feat = commit("a1b2c3d4", `feat(${scope}): add it`);
    return refusal(features(bulletOf(feat.sha, `**${scope}:** add it`)), [
      feat,
    ]);
  };

  it.each(["Canary", "can ary", "*", "<b>"])(
    "refuses the scope %j",
    (scope) => {
      expect(scoped(scope)).toEqual({
        rule: 15,
        reason: `the scope "${scope}" of commit a1b2c3d has a character that is not a-z, 0-9, "-", "_", ".", "/" or ","`,
      });
    },
  );

  it("proves a scope with each allowed character", () => {
    expect(scoped("a-b_c.d/e,f9")).toBeUndefined();
  });
});

describe("rule 16, markup that release-please reads in the notes", () => {
  it.each([
    ["<details", "`<details>`"],
    ["<summary", "`<SUMMARY>`"],
    ["<!--", "`<!--`"],
  ])("refuses %s, in a backtick span too", (marker, text) => {
    expect(featureWith(`add ${text}`, `add ${text}`)).toEqual({
      rule: 16,
      reason: `the section holds "${marker}"`,
    });
  });
});
