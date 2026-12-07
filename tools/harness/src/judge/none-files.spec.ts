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

  it("names a file under .claude/, whatever its extension", () => {
    expect(unreadable(as(file(".claude/hooks/guard.ts"), "modified"))).toBe(
      true,
    );
  });

  it("names a CLAUDE.md or AGENTS.md in any folder", () => {
    expect(unreadable(as(file("tools/kore/CLAUDE.md"), "modified"))).toBe(true);
    expect(unreadable(as(file("AGENTS.md"), "modified"))).toBe(true);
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
