import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import { addsSource, unreadable } from "./none-files.js";
import { file } from "./tooling.fixtures.js";

const as = (
  changed: ChangedFile,
  status: ChangedFile["status"],
): ChangedFile => ({ ...changed, status });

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
