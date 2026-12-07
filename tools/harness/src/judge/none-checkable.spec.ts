import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor } from "./hints.js";
import { add, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({
  isTooling: (f: { path: string }) => f.path.startsWith("tools/"),
}));
vi.mock("./charter-paths.js", () => ({ isCharterPath: () => false }));

const none = (files: ChangedFile[]) => hintsFor("none", files, [], []);

const as = (
  changed: ChangedFile,
  status: ChangedFile["status"],
): ChangedFile => ({
  ...changed,
  status,
});

const UNCHECKABLE = [
  "tools/kore/scripts/ship.sh",
  "tools/kore/.husky/pre-commit",
  ".mise.toml",
  "infra/tasks/deploy.toml",
  "CLAUDE.md",
  "docs/agents/issue-tracker.md",
  "tools/kore/AGENTS.md",
  ".claude/agents/judge.md",
  ".claude/hooks/guard.ts",
  "skills/bin/notes.md",
];

describe("hintsFor none: a file the rule cannot read is refused whatever its status", () => {
  for (const path of UNCHECKABLE) {
    it(`names ${path} when it is modified`, () => {
      expect(
        none([as(file(path, [[add("echo changed")]]), "modified")])
          .uncheckedFiles,
      ).toEqual([path]);
    });
  }

  it("names a shell file that is deleted, since its removal is a behaviour change", () => {
    expect(
      none([{ ...file("tools/kore/scripts/ship.sh"), deleted: true }])
        .uncheckedFiles,
    ).toEqual(["tools/kore/scripts/ship.sh"]);
  });

  it("names a rename into a prompt path, though the diff adds no line", () => {
    expect(
      none([as(file("AGENTS.md", [], "docs/notes.md"), "renamed")])
        .uncheckedFiles,
    ).toEqual(["docs/notes.md -> AGENTS.md"]);
  });

  it("names a pure rename of a shell file", () => {
    expect(
      none([
        as(
          file("tools/kore/scripts/b.sh", [], "tools/kore/scripts/a.sh"),
          "renamed",
        ),
      ]).uncheckedFiles,
    ).toEqual(["tools/kore/scripts/a.sh -> tools/kore/scripts/b.sh"]);
  });

  it("leaves out a modified TypeScript source, which the rule reads", () => {
    expect(
      none([
        as(file("tools/kore/src/a.ts", [[add("const x = 1;")]]), "modified"),
      ]).uncheckedFiles,
    ).toEqual([]);
  });

  it("leaves out a markdown doc outside the prompt paths, which the rule reads", () => {
    expect(
      none([as(file("docs/guides/howto.md", [[add("Run it.")]]), "modified")])
        .uncheckedFiles,
    ).toEqual([]);
  });
});

describe("hintsFor none: a file the diff adds, copies or renames is refused unless it is a test or doc", () => {
  it("names an added markdown file under docs/agents/, a prompt path", () => {
    expect(
      none([as(file("docs/agents/new.md"), "added")]).addedSourceFiles,
    ).toEqual(["docs/agents/new.md"]);
  });

  it("names an added CLAUDE.md in any folder", () => {
    expect(
      none([as(file("tools/kore/CLAUDE.md"), "added")]).addedSourceFiles,
    ).toEqual(["tools/kore/CLAUDE.md"]);
  });

  it("names an added AGENTS.md", () => {
    expect(none([as(file("AGENTS.md"), "added")]).addedSourceFiles).toEqual([
      "AGENTS.md",
    ]);
  });

  it("names a pure rename of a test file to a non-test source", () => {
    expect(
      none([
        as(
          file("tools/kore/src/a.ts", [], "tools/kore/src/a.spec.ts"),
          "renamed",
        ),
      ]).addedSourceFiles,
    ).toEqual(["tools/kore/src/a.ts"]);
  });

  it("leaves out a pure rename of a markdown doc between two doc paths", () => {
    expect(
      none([as(file("docs/b.md", [], "docs/a.md"), "renamed")])
        .addedSourceFiles,
    ).toEqual([]);
  });
});

describe("hintsFor none: tooling that acts outside the repository, in JavaScript or TypeScript", () => {
  it("names a tooling file that reads the home directory through process.env.HOME", () => {
    expect(
      none([
        file("tools/kore/src/paths.ts", [
          [add("const home = process.env.HOME;")],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/kore/src/paths.ts"]);
  });

  it('names a tooling file that reads the home directory through process.env["HOME"]', () => {
    expect(
      none([
        file("tools/kore/src/paths.ts", [
          [add('const home = process.env["HOME"];')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/kore/src/paths.ts"]);
  });

  it("names a tooling file that names a path under the home directory with ~/", () => {
    expect(
      none([
        file("tools/kore/src/cache.ts", [
          [add('const dir = "~/.config/kore";')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/kore/src/cache.ts"]);
  });

  it("names a tooling file that calls a bare exec", () => {
    expect(
      none([
        file("tools/kore/src/run.ts", [[add('exec("git push origin main");')]]),
      ]).externalPaths,
    ).toEqual(["tools/kore/src/run.ts"]);
  });

  it("leaves out a regular expression exec, which runs no process", () => {
    expect(
      none([
        file("tools/kore/src/parse.ts", [
          [add("const found = FIX_TYPE.exec(title);")],
        ]),
      ]).externalPaths,
    ).toEqual([]);
  });
});
