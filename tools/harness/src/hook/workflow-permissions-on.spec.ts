import { describe, expect, it } from "vitest";
import { UNREADABLE, release } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const RELEASE_ON =
  'on:\n  push:\n    tags: ["v[0-9]+.[0-9]+.[0-9]+"]\n  workflow_dispatch:\n';

const releaseWithOn = (on: string) => release().replace(RELEASE_ON, on);

describe("permissionProblems: an on: value the guard cannot read whole in release.yaml", () => {
  it("refuses a wrapped trigger list that hides pull_request, which could mint a trusted signature", () => {
    expect(
      permissionProblems({
        "release.yaml": releaseWithOn("on: [push,\n  pull_request]\n"),
      }),
    ).toEqual([UNREADABLE("release.yaml", "on: [push,")]);
  });

  it("refuses a flow mapping of triggers, which hides pull_request from the PR gate", () => {
    expect(
      permissionProblems({
        "release.yaml": releaseWithOn("on: {push: null, pull_request: null}\n"),
      }),
    ).toEqual([
      UNREADABLE("release.yaml", "on: {push: null, pull_request: null}"),
    ]);
  });

  it("keeps the block form of the tag trigger accepted", () => {
    expect(permissionProblems({ "release.yaml": release() })).toEqual([]);
  });
});
