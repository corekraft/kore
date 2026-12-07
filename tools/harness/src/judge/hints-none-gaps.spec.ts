import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor } from "./hints.js";
import { add, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({
  isTooling: (f: { path: string }) => f.path.startsWith("tools/harness/"),
}));
vi.mock("./charter-paths.js", () => ({ isCharterPath: () => false }));

const none = (files: ChangedFile[]) => hintsFor("none", files, [], []);

const withStatus = (
  changed: ChangedFile,
  status: ChangedFile["status"],
): ChangedFile => ({ ...changed, status });

describe("hintsFor none: only a file named as a test exempts an added file", () => {
  it("names a file whose name has .spec. in the middle, such as route.spec.handler.ts", () => {
    expect(
      none([withStatus(file("tools/kore/src/route.spec.handler.ts"), "added")])
        .addedSourceFiles,
    ).toEqual(["tools/kore/src/route.spec.handler.ts"]);
  });

  it("names a file whose name has .test. in the middle, such as route.test.handler.ts", () => {
    expect(
      none([withStatus(file("tools/kore/src/route.test.handler.ts"), "added")])
        .addedSourceFiles,
    ).toEqual(["tools/kore/src/route.test.handler.ts"]);
  });

  it("leaves out an added file that is a test", () => {
    expect(
      none([withStatus(file("tools/kore/src/route.spec.ts"), "added")])
        .addedSourceFiles,
    ).toEqual([]);
  });
});

describe("hintsFor none: a rename that adds code is checked too", () => {
  it("names a renamed file whose diff adds lines", () => {
    expect(
      none([
        withStatus(
          file(
            "tools/harness/src/judge/moved.ts",
            [[add("export const extra = 1;")]],
            "tools/harness/src/judge/was.ts",
          ),
          "renamed",
        ),
      ]).addedSourceFiles,
    ).toEqual(["tools/harness/src/judge/moved.ts"]);
  });

  it("names a rename that only moves a source file, since no move of code is a fix the rule can read", () => {
    expect(
      none([
        withStatus(
          file(
            "tools/harness/src/judge/moved.ts",
            [],
            "tools/harness/src/judge/was.ts",
          ),
          "renamed",
        ),
      ]).addedSourceFiles,
    ).toEqual(["tools/harness/src/judge/moved.ts"]);
  });
});

describe("hintsFor none: markdown that a loop reads as a prompt is not exempt", () => {
  it("names a new markdown prompt under .claude/", () => {
    expect(
      none([withStatus(file(".claude/agents/new-role.md"), "added")])
        .addedSourceFiles,
    ).toEqual([".claude/agents/new-role.md"]);
  });

  it("names a new markdown skill under skills/", () => {
    expect(
      none([withStatus(file("skills/new-flow/SKILL.md"), "added")])
        .addedSourceFiles,
    ).toEqual(["skills/new-flow/SKILL.md"]);
  });

  it("still leaves out a new markdown note outside .claude/ and skills/", () => {
    expect(
      none([withStatus(file("docs/new-note.md"), "added")]).addedSourceFiles,
    ).toEqual([]);
  });
});

describe("hintsFor none: tooling that acts outside the repository is named", () => {
  it("names a tooling file that adds a process spawn", () => {
    expect(
      none([
        file("tools/harness/src/judge/poster.ts", [
          [add('const out = execFileSync("gh", ["issue", "list"]);')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/poster.ts"]);
  });

  it("names a tooling file that adds a network call", () => {
    expect(
      none([
        file("tools/harness/src/judge/fetch-it.ts", [
          [add("const body = await fetch(url);")],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/fetch-it.ts"]);
  });

  it("names a tooling file that reads the home directory", () => {
    expect(
      none([
        file("tools/harness/src/judge/home.ts", [
          [add("const dir = homedir();")],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/home.ts"]);
  });
});

describe("hintsFor none: tooling that calls out through the runner, gh or api is named", () => {
  it("names a tooling file that starts a command through the runner", () => {
    expect(
      none([
        file("tools/harness/src/judge/post.ts", [
          [add('await deps.runner.run("gh", ["issue", "close"]);')],
        ]),
      ]).externalPaths,
    ).toEqual(["tools/harness/src/judge/post.ts"]);
  });

  it("names a tooling file that calls the gh helper or the api reader", () => {
    expect(
      none([
        file("tools/harness/src/judge/read.ts", [
          [add('await gh(ctx, ["pr"]);')],
        ]),
        file("tools/harness/src/judge/api.ts", [[add("await api(args);")]]),
      ]).externalPaths,
    ).toEqual([
      "tools/harness/src/judge/read.ts",
      "tools/harness/src/judge/api.ts",
    ]);
  });

  it("leaves out a markdown doc whose added line names a call, since no doc runs", () => {
    expect(
      none([
        file("docs/guides/net.md", [
          [add("Call fetch or spawn from the runner.")],
        ]),
      ]).externalPaths,
    ).toEqual([]);
  });

  it("leaves out a tooling file that adds only in-repository logic", () => {
    expect(
      none([
        file("tools/harness/src/judge/pure.ts", [
          [add("export const total = items.length;")],
        ]),
      ]).externalPaths,
    ).toEqual([]);
  });

  it("leaves out a test that mocks a spawn, since no test ships", () => {
    expect(
      none([
        file("tools/harness/src/judge/poster.spec.ts", [
          [add('const out = execFileSync("gh", ["issue", "list"]);')],
        ]),
      ]).externalPaths,
    ).toEqual([]);
  });
});
