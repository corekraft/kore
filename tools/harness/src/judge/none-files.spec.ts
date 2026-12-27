import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import {
  addedFailures,
  addsSource,
  titleFailures,
  unreadable,
  uncheckedFailures,
} from "./none-files.js";
import { file } from "./tooling.fixtures.js";

const as = (
  changed: ChangedFile,
  status: ChangedFile["status"],
): ChangedFile => ({ ...changed, status });

const FIXTURE = "tools/harness/src/cli/flag-app-help.fixture.txt";
const NEW_FIXTURE = "tools/harness/src/cli/new.fixture.txt";
const RERUN = "Check `gh auth status`, then rerun the precheck.";
const TITLE_FAIL = (title: string) =>
  `the title "${title}" is not a fix title (type fix, no !)`;
const UNCHECKED = (paths: string) =>
  `the diff changes a file that the none rule cannot read: ${paths}. None reads only TypeScript, JavaScript and markdown outside the prompt paths (.claude/, skills/, docs/agents/, docs/principles/, CLAUDE.md, AGENTS.md). Declare a safety pattern that fits the file, or take it out of the change`;
const ADDED = (paths: string) =>
  `the diff adds, copies or renames a file that is neither a test nor markdown outside the prompt paths: ${paths}. Declare a safety pattern that fits it, or take the file out of the change`;

describe("titleFailures: a tooling-only diff is not held to the fix title", () => {
  it("passes a feat title when the diff is tooling-only", () => {
    expect(
      titleFailures({ toolingOnly: true, title: "feat: add a flag" }),
    ).toEqual([]);
  });

  it("names a feat title when the diff is not tooling-only", () => {
    expect(
      titleFailures({ toolingOnly: false, title: "feat: add a flag" }),
    ).toEqual([TITLE_FAIL("feat: add a flag")]);
  });

  it("names an unreadable title, with how to fix it, when the diff is not tooling-only", () => {
    expect(titleFailures({ toolingOnly: false })).toEqual([
      `the pull request title could not be read. ${RERUN}`,
    ]);
  });
});

describe("uncheckedFailures: a tooling-only diff may change a file the none rule cannot read", () => {
  it("passes a .txt fixture when the diff is tooling-only", () => {
    expect(
      uncheckedFailures({ toolingOnly: true, uncheckedFiles: [FIXTURE] }),
    ).toEqual([]);
  });

  it("names the unreadable file when the diff is not tooling-only", () => {
    expect(
      uncheckedFailures({ toolingOnly: false, uncheckedFiles: [FIXTURE] }),
    ).toEqual([UNCHECKED(FIXTURE)]);
  });

  it("names the unreadable file list, with how to fix it, when the list cannot be read", () => {
    expect(uncheckedFailures({})).toEqual([
      `the files the diff changes could not be read. ${RERUN}`,
    ]);
  });
});

describe("addedFailures: a tooling-only diff may add a file that is neither a test nor markdown", () => {
  it("passes an added .txt fixture when the diff is tooling-only", () => {
    expect(
      addedFailures({ toolingOnly: true, addedSourceFiles: [NEW_FIXTURE] }),
    ).toEqual([]);
  });

  it("names the added file when the diff is not tooling-only", () => {
    expect(
      addedFailures({ toolingOnly: false, addedSourceFiles: [NEW_FIXTURE] }),
    ).toEqual([ADDED(NEW_FIXTURE)]);
  });

  it("names the added file list, with how to fix it, when the list cannot be read", () => {
    expect(addedFailures({})).toEqual([
      `the files the diff adds could not be read. ${RERUN}`,
    ]);
  });
});

describe("addsSource: a file that is added, copied or renamed must be a test or markdown", () => {
  it("names an added TypeScript source", () => {
    expect(addsSource(as(file("tools/kore/src/a.ts"), "added"))).toBe(true);
  });

  it("leaves out an added test file", () => {
    expect(addsSource(as(file("tools/kore/src/a.spec.ts"), "added"))).toBe(
      false,
    );
  });

  it("leaves out an added markdown doc outside the prompt paths", () => {
    expect(addsSource(as(file("docs/guides/a.md"), "added"))).toBe(false);
  });

  it("names an added markdown file under docs/agents/", () => {
    expect(addsSource(as(file("docs/agents/a.md"), "added"))).toBe(true);
  });

  it("names a file whose name has .spec. in the middle, such as route.spec.handler.ts", () => {
    expect(
      addsSource(as(file("tools/kore/src/route.spec.handler.ts"), "added")),
    ).toBe(true);
  });

  it("names a file whose name has .test. in the middle, such as route.test.handler.ts", () => {
    expect(
      addsSource(as(file("tools/kore/src/route.test.handler.ts"), "added")),
    ).toBe(true);
  });

  it("names an added CLAUDE.md in any folder", () => {
    expect(addsSource(as(file("tools/kore/CLAUDE.md"), "added"))).toBe(true);
  });

  it("names an added AGENTS.md", () => {
    expect(addsSource(as(file("AGENTS.md"), "added"))).toBe(true);
  });

  it("names an added markdown prompt under .claude/", () => {
    expect(addsSource(as(file(".claude/agents/new-role.md"), "added"))).toBe(
      true,
    );
  });

  it("names an added markdown skill under skills/", () => {
    expect(addsSource(as(file("skills/new-flow/SKILL.md"), "added"))).toBe(
      true,
    );
  });

  it("names a rename that moves a test to a non-test source, though it adds no line", () => {
    expect(
      addsSource(
        as(
          file("tools/kore/src/a.ts", [], "tools/kore/src/a.spec.ts"),
          "renamed",
        ),
      ),
    ).toBe(true);
  });

  it("leaves out a pure rename of a markdown doc between two doc paths", () => {
    expect(addsSource(as(file("docs/b.md", [], "docs/a.md"), "renamed"))).toBe(
      false,
    );
  });

  it("leaves out a modified source, which the rule reads in place", () => {
    expect(addsSource(as(file("tools/kore/src/a.ts"), "modified"))).toBe(false);
  });
});

describe("unreadable: a file the rule cannot read is named, whatever its status", () => {
  it("names a shell file", () => {
    expect(unreadable(as(file("tools/kore/scripts/ship.sh"), "modified"))).toBe(
      true,
    );
  });

  it("names a hook file with no extension", () => {
    expect(
      unreadable(as(file("tools/kore/.husky/pre-commit"), "modified")),
    ).toBe(true);
  });

  it("names a task or configuration file that is not code or markdown", () => {
    expect(unreadable(as(file(".mise.toml"), "modified"))).toBe(true);
    expect(unreadable(as(file("infra/tasks/deploy.toml"), "modified"))).toBe(
      true,
    );
  });

  it("names a file under .claude/, whatever its extension", () => {
    expect(unreadable(as(file(".claude/hooks/guard.ts"), "modified"))).toBe(
      true,
    );
    expect(unreadable(as(file(".claude/agents/judge.md"), "modified"))).toBe(
      true,
    );
  });

  it("names a markdown prompt under docs/agents/ or skills/", () => {
    expect(
      unreadable(as(file("docs/agents/issue-tracker.md"), "modified")),
    ).toBe(true);
    expect(unreadable(as(file("skills/bin/notes.md"), "modified"))).toBe(true);
  });

  it("names a principle file, since the rules live there", () => {
    expect(
      unreadable(as(file("docs/principles/safety/fail-closed.md"), "modified")),
    ).toBe(true);
    expect(
      addsSource(as(file("docs/principles/code/new-rule.md"), "added")),
    ).toBe(true);
  });

  it("names a CLAUDE.md or AGENTS.md in any folder", () => {
    expect(unreadable(as(file("tools/kore/CLAUDE.md"), "modified"))).toBe(true);
    expect(unreadable(as(file("AGENTS.md"), "modified"))).toBe(true);
  });

  it("names a deleted shell file, since its removal is a behaviour change", () => {
    expect(
      unreadable({ ...file("tools/kore/scripts/ship.sh"), deleted: true }),
    ).toBe(true);
  });

  it("names a pure rename of a shell file", () => {
    expect(
      unreadable(
        as(
          file("tools/kore/scripts/b.sh", [], "tools/kore/scripts/a.sh"),
          "renamed",
        ),
      ),
    ).toBe(true);
  });

  it("names a rename whose old path is a prompt", () => {
    expect(unreadable(as(file("docs/a.md", [], "AGENTS.md"), "renamed"))).toBe(
      true,
    );
  });

  it("leaves out a TypeScript source and a markdown doc outside the prompt paths", () => {
    expect(unreadable(as(file("tools/kore/src/a.ts"), "modified"))).toBe(false);
    expect(unreadable(as(file("docs/guides/a.md"), "modified"))).toBe(false);
  });
});
