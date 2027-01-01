import { describe, expect, it } from "vitest";
import { UNREADABLE, release } from "./workflow-permissions-support.js";
import { parseWorkflow, permissionProblems } from "./workflow-permissions.js";
import { triggers } from "./workflow-permissions-on.js";

const RELEASE_ON =
  'on:\n  push:\n    tags: ["v[0-9]+.[0-9]+.[0-9]+"]\n  workflow_dispatch:\n';

const releaseWithOn = (on: string) => release().replace(RELEASE_ON, on);

describe("permissionProblems: an on: value the guard cannot read whole in release.yaml", () => {
  it("refuses a wrapped trigger list that hides pull_request, which could mint a trusted signature", () => {
    expect(
      permissionProblems(
        {
          "release.yaml": releaseWithOn("on: [push,\n  pull_request]\n"),
        },
        true,
      ),
    ).toEqual([UNREADABLE("release.yaml", "on: [push,")]);
  });

  it("refuses a flow mapping of triggers, which hides pull_request from the PR gate", () => {
    expect(
      permissionProblems(
        {
          "release.yaml": releaseWithOn(
            "on: {push: null, pull_request: null}\n",
          ),
        },
        true,
      ),
    ).toEqual([
      UNREADABLE("release.yaml", "on: {push: null, pull_request: null}"),
    ]);
  });

  it("refuses a mapping inside a flow list with unreadableOn", () => {
    expect(
      permissionProblems(
        {
          "release.yaml": releaseWithOn("on: [push, {pull_request: null}]\n"),
        },
        true,
      ),
    ).toEqual([UNREADABLE("release.yaml", "on: [push, {pull_request: null}]")]);
  });

  it("keeps the block form of the tag trigger accepted", () => {
    expect(permissionProblems({ "release.yaml": release() }, true)).toEqual([]);
  });
});

describe("permissionProblems: with the flag off, the release on: value keeps its verdicts", () => {
  const PR =
    "release.yaml: must not run on pull_request; a pull request could mint a trusted signature, so remove the trigger";

  it("refuses a wrapped trigger list that holds pull_request", () => {
    expect(
      permissionProblems(
        {
          "release.yaml": releaseWithOn("on: [push,\n  pull_request]\n"),
        },
        false,
      ),
    ).toEqual([PR]);
  });

  it("refuses a flow mapping of triggers that holds pull_request", () => {
    expect(
      permissionProblems(
        {
          "release.yaml": releaseWithOn(
            "on: {push: null, pull_request: null}\n",
          ),
        },
        false,
      ),
    ).toEqual([PR]);
  });

  it("refuses a mapping inside a flow list with unreadableOn", () => {
    expect(
      permissionProblems(
        {
          "release.yaml": releaseWithOn("on: [push, {pull_request: null}]\n"),
        },
        false,
      ),
    ).toEqual([UNREADABLE("release.yaml", "on: [push, {pull_request: null}]")]);
  });

  it("keeps the block form of the tag trigger accepted", () => {
    expect(permissionProblems({ "release.yaml": release() }, false)).toEqual(
      [],
    );
  });
});

describe("permissionProblems: an on: value that is missing or null", () => {
  it("refuses a release workflow with no on key", () => {
    expect(
      permissionProblems(
        { "release.yaml": release().replace(RELEASE_ON, "") },
        true,
      ),
    ).toEqual([UNREADABLE("release.yaml", "on")]);
  });

  it("refuses a release workflow whose on value is null", () => {
    expect(
      permissionProblems(
        { "release.yaml": release().replace(RELEASE_ON, "on: null\n") },
        true,
      ),
    ).toEqual([UNREADABLE("release.yaml", "on: null")]);
  });

  it("refuses a release workflow whose on: has nothing after it", () => {
    expect(
      permissionProblems(
        { "release.yaml": release().replace(RELEASE_ON, "on:\n") },
        true,
      ),
    ).toEqual([UNREADABLE("release.yaml", "on")]);
  });
});

describe("permissionProblems: a file with both on: and true: keys", () => {
  const both = release().replace(
    "permissions:\n",
    "true:\n  pull_request:\npermissions:\n",
  );

  it.each([true, false])(
    "refuses both keys with the flag %s, naming the one key to keep",
    (flag) => {
      expect(permissionProblems({ "release.yaml": both }, flag)).toEqual([
        "release.yaml: on: appears more than once; keep one on: key",
      ]);
    },
  );
});

describe("triggers: values parsed from YAML", () => {
  it("refuses a mapping inside a flow list", () => {
    const { workflow } = parseWorkflow("on: [push, {pull_request: null}]\n");
    expect(triggers(workflow["on"])).toBeNull();
  });

  it("refuses a nested list inside a flow list", () => {
    const { workflow } = parseWorkflow("on: [push, [pull_request]]\n");
    expect(triggers(workflow["on"])).toBeNull();
  });

  it.each([
    ["a number", "on: 123\n", "123"],
    ["a boolean", "on: true\n", "true"],
  ])("reads %s scalar as its trigger text", (_kind, yaml, name) => {
    const { workflow } = parseWorkflow(yaml);
    expect(triggers(workflow["on"])).toEqual([name]);
  });

  it.each([
    ["missing", undefined],
    ["null", null],
  ])("refuses an on value that is %s", (_form, on) => {
    expect(triggers(on)).toBeNull();
  });
});
