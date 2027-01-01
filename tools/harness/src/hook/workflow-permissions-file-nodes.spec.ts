import { describe, expect, it } from "vitest";
import { readonly, release } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const RELEASE_ON =
  'on:\n  push:\n    tags: ["v[0-9]+.[0-9]+.[0-9]+"]\n  workflow_dispatch:\n';

describe("permissionProblems: explicit tags on on:", () => {
  it("refuses the !!set tag on on:, naming the file, the line and the fix, with no trigger list read", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "on:\n  pull_request:",
      "on: !!set {}",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 2: explicit YAML tag !!set; write it without the tag",
    ]);
  });

  it("refuses a !!merge tag on a map under on:, before the parser's warning, naming the file, the line and the fix", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "on:\n  pull_request:",
      "on: !!merge {push: null}",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 2: explicit YAML tag !!merge; write it without the tag",
    ]);
  });

  it("refuses a release trigger list under a !!set tag, so pull_request is neither lost nor read as an empty list", () => {
    const text = release().replace(
      RELEASE_ON,
      "on: !!set {push: null, pull_request: null}\n",
    );
    expect(permissionProblems({ "release.yaml": text })).toEqual([
      "release.yaml: line 2: explicit YAML tag !!set; write it without the tag",
    ]);
  });
});

describe("permissionProblems: explicit YAML tags and self-referring aliases", () => {
  it("refuses an explicit tag on the on: value, naming the file, the line and the fix", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "on:\n  pull_request:",
      "on: !!str push",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 2: explicit YAML tag !!str; write it without the tag",
    ]);
  });

  it("refuses an explicit tag in another part of a workflow, naming the file, the line and the fix", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "runs-on: ubuntu-latest",
      "runs-on: !!str ubuntu-latest",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 8: explicit YAML tag !!str; write it without the tag",
    ]);
  });

  it("refuses an alias that refers to its own anchor, naming the file and the line without overflowing the stack", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "permissions:\n  contents: read",
      "permissions: &p\n  contents: *p",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([
      "ci.yml: line 5: alias *p refers to its own anchor &p, which it sits inside; remove the alias",
    ]);
  });

  it("accepts a normal anchor and an alias that points to a sibling", () => {
    const text = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "    steps:\n      - run: echo hi",
      "    env: &env\n      FOO: bar\n    steps:\n      - run: echo hi\n  other:\n    runs-on: ubuntu-latest\n    permissions:\n      contents: read\n    env: *env\n    steps:\n      - run: echo hi",
    );
    expect(permissionProblems({ "ci.yml": text })).toEqual([]);
  });

  it("names the file in each refusal when two files each refuse", () => {
    const tagged = (readonly("ci.yml")["ci.yml"] ?? "").replace(
      "runs-on: ubuntu-latest",
      "runs-on: !!str ubuntu-latest",
    );
    const aliased = (readonly("other.yml")["other.yml"] ?? "").replace(
      "permissions:\n  contents: read",
      "permissions: &p\n  contents: *p",
    );
    expect(
      permissionProblems({ "ci.yml": tagged, "other.yml": aliased }),
    ).toEqual([
      "ci.yml: line 8: explicit YAML tag !!str; write it without the tag",
      "other.yml: line 5: alias *p refers to its own anchor &p, which it sits inside; remove the alias",
    ]);
  });
});
