import { describe, expect, it } from "vitest";
import { SIGNERS } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

const FILE = "cockpit-publish.yml";

const cockpit = (job: string, permissions: string) => `name: cockpit-publish
on:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  ${job}:
    runs-on: ubuntu-latest
    permissions:
${permissions}
    steps:
      - run: echo publish
`;

const check = (text: string, file = FILE) =>
  permissionProblems({ [file]: text }, true);

const PUBLISH_READ = [
  "      contents: read",
  "      issues: read",
  "      pull-requests: read",
  "      id-token: write",
].join("\n");

describe("permissionProblems: the cockpit publish job may request an OIDC token", () => {
  it("accepts id-token write on the job publish of cockpit-publish.yml", () => {
    expect(check(cockpit("publish", PUBLISH_READ))).toEqual([]);
  });

  it("refuses id-token write on any other job of cockpit-publish.yml", () => {
    expect(check(cockpit("report", PUBLISH_READ))).toEqual([
      `${FILE}: job report requests id-token: write; ${SIGNERS}`,
    ]);
  });

  it("refuses id-token write on the job publish of any other file", () => {
    expect(
      check(cockpit("publish", PUBLISH_READ), "cockpit-publish-copy.yml"),
    ).toEqual([
      `cockpit-publish-copy.yml: job publish requests id-token: write; ${SIGNERS}`,
    ]);
  });

  it("refuses packages write on the job publish", () => {
    const permissions = `${PUBLISH_READ}\n      packages: write`;
    expect(check(cockpit("publish", permissions))).toEqual([
      `${FILE}: job publish requests packages: write; ${SIGNERS}`,
    ]);
  });

  it.each(["contents", "issues", "pull-requests"])(
    "refuses %s write on the job publish",
    (scope) => {
      const permissions = `${PUBLISH_READ}\n      ${scope}: write`;
      expect(check(cockpit("publish", permissions))).toEqual([
        `${FILE}: job publish requests ${scope}: write; only release.yaml may write, so drop it`,
      ]);
    },
  );
});
